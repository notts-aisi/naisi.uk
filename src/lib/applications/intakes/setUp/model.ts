import { londonClockLabel, londonDayLabel } from "@/lib/courses/londonLabels";
import { addDaysToKey, isValidDateKey } from "@/lib/courses/weekPlan";
import { WEEK_PLAN_READ_ONLY } from "@/lib/courses/weekPlanEdit/words";
import type { IntakeApplications, IntakeStatus, JoinMode, PhaseColour, SessionsMode, TimelinePhase, TimelineWeek } from "../model";

/**
 * AN INTAKE AS ITS SETTING UP SHOWS IT: what the Settings tab, the guided
 * page that starts an intake and the home's checklist are handed, and the
 * words each says about it. Plain data a browser can hold (every instant an
 * ISO string), and pure functions of it, with no Firestore import. The
 * server's reads that fill it are in `./load.ts`.
 *
 * Staff only: an admin or the intake's lead. It carries names of the
 * intake's lead and reviewers and counts of places, never an address, an
 * application or anything a person wrote.
 */

/** Who is reading: an admin, or the intake's lead. */
export type SetUpReader = "admin" | "lead";

/** Somebody on the intake, by name. */
export type SetUpPerson = { uid: string; name: string };

/** A reviewer, with the line under their name. */
export type SetUpReviewer = SetUpPerson & { note: ReviewerNote };

export type ReviewerNote = "lead" | "admin" | "reviewer";

/** One part of the weeks: a run of weeks in one phase, which have a session each week or none. */
export type WeeksPart = { id: string; name: string; colour: PhaseColour; from: number; to: number; sessions: boolean };

export type SetUpView = {
  reader: SetUpReader;
  termId: string;
  termLabel: string;
  intakeId: string;
  courseId: string | null;
  /** The course's name, as the intake carries it. */
  name: string;
  /** The intake's own address in the course hub. */
  hub: string;
  /** The review routes' address, for the reviewers' one-person changes. */
  reviewApi: string;
  status: IntakeStatus;
  applications: IntakeApplications;
  joinMode: JoinMode;
  /** Taken off its term: nothing more is changed on it. */
  takenOff: boolean;
  opensAt: string | null;
  applyBy: string | null;
  rollingEndsAt: string | null;
  resultsBy: string | null;
  groupsOutOn: string | null;
  week1: string | null;
  /** Week 1 can no longer change: the run has started, or its groups have gone out. */
  week1Fixed: boolean;
  /** The run's groups have gone out: its week plan is read only, as on the Weeks tab. */
  groupsOut: boolean;
  /** The run's plan, as week numbers and breaks, for dating each week; null while the intake names no run. */
  plan: ({ kind: "week"; weekNumber: number } | { kind: "break" })[] | null;
  timeline: { phases: TimelinePhase[]; weeks: TimelineWeek[] };
  places: number | null;
  /** Places held, and of those how many have said they are coming. */
  held: number;
  coming: number;
  /**
   * How many places sent and not withdrawn, answered or not, promised the person their group by the day groups go
   * out as it is stored now (`groupsOutOn`): said under that field while its day is changed. Null with none.
   */
  promisedGroupsBy: number | null;
  peoplePerGroup: number | null;
  sessionsMode: SessionsMode;
  lead: SetUpPerson | null;
  /** The co-leads beside the lead, in the order they were named: each leads the intake as the lead does. */
  coLeads: SetUpPerson[];
  /** Whether another lead can be added: fewer than four leads in all. */
  roomForALead: boolean;
  reviewers: SetUpReviewer[];
  /** Who could be named a lead: an admin's reading alone; empty for the lead. */
  leadChoices: SetUpPerson[];
  /** Who could be added as a reviewer. */
  reviewerChoices: SetUpPerson[];
  /** The confirmation email's test, as worded now. */
  confirmation: "none" | "stale" | "fresh";
  /** The usual outcome emails not yet tested as worded now. */
  outcomeEmailsUntested: number;
  /** The intake's own questions. */
  questions: { sections: number; questions: number };
  checked: { dates: boolean; questions: boolean };
  /**
   * Where it was started from, by the term's name, with what came across
   * (`CopiedParts`, read from that intake as it is now); null for an intake
   * set up from nothing.
   */
  startedFrom: ({ termLabel: string } & CopiedParts) | null;
  /**
   * The earlier term it could be started from, with what would come across:
   * read only for the guided page, for an admin, and only while Start from
   * would overwrite nothing (a draft never started from another, with nothing
   * it fills set). Null otherwise.
   */
  lastTerm: ({ termLabel: string } & CopiedParts) | null;
  /**
   * "People can hold this alongside": the term's other intakes, by their course's name, in the term's order (one
   * taken off its term only while it is still ticked), and which are ticked. An admin ticks them; the lead sees them.
   */
  alongside: { options: { intakeId: string; name: string }[]; ticked: string[] };
};

/**
 * What Start from brings across beside the dates, the places and how people
 * join, which it always does: how many weeks the earlier intake's plan has
 * (null for none, so no weeks), and whether the group size and where sessions
 * are held came too (the earlier intake had its settings).
 */
export type CopiedParts = { weeks: number | null; sessions: boolean };

// ---------------------------------------------------------------------------
// Dates in words
// ---------------------------------------------------------------------------

/** "Mon 8 Feb" for a civil date, read at midday so no clock change moves it; null for none. */
export function dayLabel(day: string | null): string | null {
  if (!day || !isValidDateKey(day)) return null;
  return londonDayLabel(new Date(`${day}T12:00:00Z`));
}

/** "Mon 4 Jan, 9am" for an instant, in London; null for none. */
export function instantLabel(iso: string | null): string | null {
  if (!iso) return null;
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  return `${londonDayLabel(at)}, ${londonClockLabel(at)}`;
}

/** The parts of an intake's weeks, from its timeline: runs of weeks 1 and up in one phase, in order. */
export function partsOf(timeline: { phases: readonly TimelinePhase[]; weeks: readonly TimelineWeek[] }): WeeksPart[] {
  const weeks = timeline.weeks.filter((week) => week.number >= 1).sort((a, b) => a.number - b.number);
  const parts: WeeksPart[] = [];
  for (const week of weeks) {
    const last = parts[parts.length - 1];
    const phaseId = week.phaseId ?? "";
    if (last && last.id === phaseId && last.to === week.number - 1) {
      last.to = week.number;
      continue;
    }
    const phase = timeline.phases.find((each) => each.id === week.phaseId);
    parts.push({
      id: phaseId,
      name: phase?.name ?? "",
      colour: phase?.colour ?? "programme",
      from: week.number,
      to: week.number,
      sessions: phase?.sessions !== "none",
    });
  }
  return parts;
}

/**
 * The Monday week `n` starts on: week 1's day, moved on by every slot of the
 * run's plan before it (a break is a slot too). A week past the plan's end is
 * dated as if it followed straight on. Null with no week 1.
 */
export function weekStartsOn(week1: string | null, plan: SetUpView["plan"], n: number): string | null {
  if (!week1 || !isValidDateKey(week1) || n < 1) return null;
  const slots = plan ?? [];
  let seen = 0;
  for (const [index, slot] of slots.entries()) {
    if (slot.kind !== "week") continue;
    seen += 1;
    if (seen === n) return addDaysToKey(week1, index * 7);
  }
  return addDaysToKey(week1, (slots.length + (n - seen - 1)) * 7);
}

/** The Friday that ends week `n`. */
export function weekEndsOn(week1: string | null, plan: SetUpView["plan"], n: number): string | null {
  const start = weekStartsOn(week1, plan, n);
  return start ? addDaysToKey(start, 4) : null;
}

/** "Weeks 1 to 6", "Weeks 7 and 8", "Week 9". */
export function weekSpanWords(from: number, to: number): string {
  if (from === to) return `Week ${from}`;
  return to === from + 1 ? `Weeks ${from} and ${to}` : `Weeks ${from} to ${to}`;
}

/** "Weeks 1 to 6, Mon 8 Feb to Fri 19 Mar", or the weeks alone with no week 1 yet. */
export function partDatesWords(view: Pick<SetUpView, "week1" | "plan">, part: Pick<WeeksPart, "from" | "to">, joiner = ", "): string {
  const span = weekSpanWords(part.from, part.to);
  const from = dayLabel(weekStartsOn(view.week1, view.plan, part.from));
  const to = dayLabel(weekEndsOn(view.week1, view.plan, part.to));
  return from && to ? `${span}${joiner}${from} to ${to}` : span;
}

/** One row of a card: what it is, and what it is set to. */
export type SettingRow = { label: string; value: string };

export const NOT_SET = "Not set";

/** No number of places set, once people in a group is: a limit nobody wanted, said as such. */
export const NO_LIMIT = "No limit";

/** Whether an instant has passed. */
function passed(iso: string | null, now: Date): boolean {
  return iso !== null && new Date(iso).getTime() <= now.getTime();
}

/** The Dates card's rows, as the Settings tab draws them. */
export function datesRows(view: SetUpView, now: Date): SettingRow[] {
  const rows: SettingRow[] = [
    { label: passed(view.opensAt, now) ? "Applications opened" : "Applications open", value: instantLabel(view.opensAt) ?? NOT_SET },
    { label: "Apply by", value: instantLabel(view.applyBy) ?? NOT_SET },
    { label: "Decisions by", value: dayLabel(view.resultsBy) ?? NOT_SET },
  ];
  if (view.rollingEndsAt) {
    rows.push({
      label: passed(view.rollingEndsAt, now) ? "Applications closed" : "Applications close",
      value: londonDayOf(view.rollingEndsAt) ?? NOT_SET,
    });
  }
  rows.push({ label: "Groups go out", value: dayLabel(view.groupsOutOn) ?? NOT_SET });
  rows.push({ label: "Week 1 starts", value: dayLabel(view.week1) ?? NOT_SET });
  for (const part of partsOf(view.timeline)) {
    rows.push({ label: part.name || weekSpanWords(part.from, part.to), value: partDatesWords(view, part) });
  }
  return rows;
}

/** "Fri 5 Feb" for an instant, in London. */
export function londonDayOf(iso: string | null): string | null {
  if (!iso) return null;
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? null : londonDayLabel(at);
}

export const WEEK1_FIXED_NOTE = "Week 1 has started, so its date can’t change now. Later weeks can.";

/**
 * The note under the Dates card's rows, only while it is true: once the
 * groups have gone out the plan is read only, said in the Weeks tab's own
 * sentence; before that, once the course has started, week 1 is fixed and
 * later weeks still change. Null while nothing is fixed.
 */
export function weeksNote(view: Pick<SetUpView, "week1Fixed" | "groupsOut">): string | null {
  if (view.groupsOut) return WEEK_PLAN_READ_ONLY;
  return view.week1Fixed ? WEEK1_FIXED_NOTE : null;
}

// ---------------------------------------------------------------------------
// Places and groups
// ---------------------------------------------------------------------------

/** "40 in all. 38 taken, 1 offered", from the number set and the places held. */
export function placesLine(view: Pick<SetUpView, "places" | "held" | "coming">): string {
  const all = view.places === null ? "No limit set" : `${view.places} in all`;
  if (view.held === 0) return all;
  const offered = view.held - view.coming;
  const taken = `${view.coming} taken`;
  return offered > 0 ? `${all}. ${taken}, ${offered} offered` : `${all}. ${taken}`;
}

/** "Up to 9", or not set. */
export function groupSizeWords(peoplePerGroup: number | null): string {
  return peoplePerGroup === null ? NOT_SET : `Up to ${peoplePerGroup}`;
}

/** Where sessions are held, as a line. */
export const SESSIONS_WORDS: Record<SessionsMode, string> = {
  "in-person": "In person",
  either: "In person, with joining online allowed",
  online: "Online",
};

export const JOIN_ONLINE_LABEL = "People can join a session online";
export const JOIN_ONLINE_HINT = "It counts as coming, but not as in person.";

// ---------------------------------------------------------------------------
// How people join
// ---------------------------------------------------------------------------

/** Applications not open yet: a draft, or switched on to open on a day still ahead. */
export const NOT_OPEN_YET = "Not open yet";

/** What "By application" says: open, not open yet, closed (and on which day, when a day closed it), or off. */
export function byApplicationWords(view: Pick<SetUpView, "joinMode" | "status" | "applications" | "rollingEndsAt">, now: Date): string {
  if (view.joinMode === "invitation") return "Off";
  if (view.status === "open" || view.status === "past-deadline") return "Open";
  if (view.applications === "draft" || view.status === "draft") return NOT_OPEN_YET;
  // Closed by the day rolling applications end, which says when; a switch turned off says nothing of when.
  if (view.applications === "open" && view.rollingEndsAt && passed(view.rollingEndsAt, now)) {
    return `Closed on ${londonDayOf(view.rollingEndsAt)}`;
  }
  return "Closed";
}

export function joinRows(view: SetUpView, now: Date): SettingRow[] {
  return [
    { label: "By application", value: byApplicationWords(view, now) },
    { label: "By invitation", value: view.joinMode === "invitation" ? "On" : "Off" },
  ];
}

export const ONLY_AN_ADMIN_CHANGES = "Only an admin changes this.";

// ---------------------------------------------------------------------------
// Who leads and reviews
// ---------------------------------------------------------------------------

export const LEAD_LINE = "Can do everything on this intake but the admin-only things";
/** The kicker over the leads: one lead, or how many. */
export const leadsKicker = (count: number): string => (count > 1 ? `Leads · ${count}` : "Lead");
/** Asked once before a lead is taken off on Settings. */
export const takeOffLeadQuestion = (name: string): string => `Take ${name} off as a lead? Nobody is emailed.`;

export const REVIEWER_NOTES: Record<ReviewerNote, string> = {
  lead: "Also the lead",
  admin: "Also an admin",
  reviewer: "Reviews applications only",
};

// ---------------------------------------------------------------------------
// What only an admin does
// ---------------------------------------------------------------------------

export const ADMINS_ONLY_TITLE = "Only admins can do these";
/** The row on Settings that ticks the term's other courses a place on this one may be held beside. */
export const HELD_ALONGSIDE_LABEL = "People can hold this alongside:";
export const LEAD_SEES_THESE = "The lead sees these but can’t press them";

/**
 * The Applications row of what only an admin does: the sentence, and the
 * button. A button is offered only where pressing it changes what is stored:
 * an intake switched on to open on a day still ahead says so and offers none
 * (the switch is already on), and one closed by anything but its switch or
 * its closing day offers none either.
 */
export function applicationsRow(
  view: Pick<SetUpView, "joinMode" | "status" | "applications" | "rollingEndsAt" | "opensAt">,
  now: Date,
): { sentence: string; button: { label: string; body: Record<string, unknown> } | null } {
  if (view.joinMode === "invitation") {
    return { sentence: "This course is joined by invitation, so it has no applications to open.", button: null };
  }
  if (view.status === "open" || view.status === "past-deadline") {
    return {
      sentence: "Open, so people can apply. Closing them takes the Apply button away. Nobody is emailed.",
      button: { label: "Close applications", body: { applications: "closed" } },
    };
  }
  if (view.applications === "draft") {
    return {
      sentence: "Not open yet. Opening them puts the Apply button on the course’s page. Nobody is emailed.",
      button: { label: "Open applications", body: { applications: "open" } },
    };
  }
  if (view.applications === "open" && view.status === "draft") {
    // Switched on, opening on a day still ahead.
    const opens = instantLabel(view.opensAt);
    return { sentence: opens ? `${NOT_OPEN_YET}. They open on ${opens}.` : `${NOT_OPEN_YET}.`, button: null };
  }
  // The day rolling applications end has passed, whatever the switch says.
  const dayPassed = view.rollingEndsAt !== null && passed(view.rollingEndsAt, now);
  const closedOn = view.applications === "open" && dayPassed ? londonDayOf(view.rollingEndsAt) : null;
  // Switched on and closed by something else (the course taken off, its term archived, a date nobody can read):
  // the switch is already on, so there is nothing to press here.
  if (view.applications === "open" && !closedOn) return { sentence: "Closed, so nobody new can apply.", button: null };
  return {
    sentence: `${closedOn ? `Closed on ${closedOn}` : "Closed"}, so nobody new can apply. Opening them again puts the Apply button back. Nobody is emailed.`,
    // A closing day that has passed is cleared, whether the day or the switch closed them, so the one press opens them
    // again and keeps them open; a closing day still ahead is kept.
    button: { label: "Open applications again", body: dayPassed ? { applications: "open", rollingEndsAt: null } : { applications: "open" } },
  };
}

/** What the intake's tab on a course's page says about its applications: the stat, the sentence and the one press, if any. */
export type ApplicationsCard = ReturnType<typeof applicationsRow> & { stat: string };

/**
 * THE APPLICATIONS CARD on an intake's tab on a course's page, said exactly
 * as the Settings tab says it, read at the moment the page was read: its
 * "Applications" stat is the "By application" word (`byApplicationWords`),
 * and its sentence, its button and what the button sends are
 * `applicationsRow`'s. So the two tabs never say different things about one
 * course: one closed by its closing time reads closed on both, and reopening
 * it sends what Settings sends. Null for a combined form's programme, which
 * has no switch of its own.
 */
export function applicationsCardOf(
  intake: Pick<SetUpView, "joinMode" | "status" | "rollingEndsAt" | "opensAt"> & { applications: IntakeApplications | null },
  now: Date,
): ApplicationsCard | null {
  const { applications } = intake;
  if (applications === null) return null;
  const facts = { ...intake, applications };
  return { stat: byApplicationWords(facts, now), ...applicationsRow(facts, now) };
}

/** Applications switched on to open on a day still ahead: switched, and not open yet. */
export function opensLater(view: Pick<SetUpView, "applications" | "status">): boolean {
  return view.applications === "open" && view.status === "draft";
}

export const APPLICATIONS_OPENED = "Applications have been opened.";
export const OPENED_ON_SETTINGS = "They are opened and closed again on Settings.";

/**
 * What the guided page's foot says once applications are switched on: while
 * the opening day is still ahead, the Settings tab's own sentence for that
 * state alone ("Not open yet. They open on Mon 4 Jan, 9am."), so the page
 * agrees with its "Not open yet" pill, the head and Settings, which offers
 * nothing to press then; once open or closed, that they have been opened and
 * where they are opened and closed.
 */
export function switchedOnWords(view: Pick<SetUpView, "joinMode" | "status" | "applications" | "rollingEndsAt" | "opensAt">, now: Date): string {
  if (opensLater(view)) return applicationsRow(view, now).sentence;
  return `${APPLICATIONS_OPENED} ${OPENED_ON_SETTINGS}`;
}

/** "Take this course off Spring 2027". */
export function takeOffTitle(termLabel: string): string {
  return `Take this course off ${termLabel}`;
}

/** "For a course added by mistake. It can’t be done while 38 people hold a place." */
export function takeOffSentence(held: number): string {
  const first = "For a course added by mistake.";
  if (held === 0) return first;
  return `${first} It can’t be done while ${held} ${held === 1 ? "person holds" : "people hold"} a place.`;
}

export const TAKE_IT_OFF = "Take it off the term";

/**
 * How many places sent and not withdrawn (a reversal clears the result), answered or not, promised the person their
 * group by the day groups go out as it is stored now. The one count Settings and the Groups tab say under that day.
 */
export function promisedTheDayCount(holders: readonly { result: { outcome: string; groupsBy: string | null } | null }[], groupsOutOn: string | null): number {
  if (!groupsOutOn) return 0;
  return holders.filter((app) => app.result?.outcome === "accept" && app.result.groupsBy === groupsOutOn).length;
}

/** Under the day groups go out, while people were promised that day: "{n} people were promised their group by {day}. …" */
export function promisedGroupsBySentence(count: number, day: string): string {
  return `${count === 1 ? "1 person was" : `${count} people were`} promised their group by ${day}. Changing this does not tell them.`;
}

// ---------------------------------------------------------------------------
// Started from another term
// ---------------------------------------------------------------------------

/** "Started from Autumn 2026". */
export function startedFromTitle(termLabel: string): string {
  return `Started from ${termLabel}`;
}

/** "the plan of the 8 weeks", for a plan of `weeks` weeks. */
function planWords(weeks: number): string {
  return weeks === 1 ? "the plan of the one week" : `the plan of the ${weeks} weeks`;
}

/** "a, b, and c": the parts copied, some of which say "and" themselves. */
function listWords(items: readonly string[]): string {
  if (items.length <= 2) return items.join(" and ");
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

/** What came across, in order: the plan of weeks, the places (and group size), where sessions are held, how people join. */
function copiedItems(copied: CopiedParts): string[] {
  return [
    ...(copied.weeks !== null ? [planWords(copied.weeks)] : []),
    copied.sessions ? "the places and group size" : "the places",
    ...(copied.sessions ? ["where sessions are held"] : []),
    "how people join",
  ];
}

/**
 * What a copy from another term filled in and what it left, said once
 * wherever the copy is named: only what Start from copied (the plan of weeks
 * only when the intake it came from had one, the group size and where
 * sessions are held only when it had its settings), the dates moved to
 * `termLabel`, and that reviewers and tested emails are not copied.
 */
export function startedFromWords(termLabel: string, copied: CopiedParts): string {
  return (
    `Copied: ${listWords(copiedItems(copied))}. ` +
    `The dates moved to ${termLabel}, each on the same weekday, so check them. Reviewers and tested emails aren’t copied.`
  );
}

/** What pressing "Start from {term}" will do, before it is pressed. */
export function startFromWords(fromLabel: string, termLabel: string, copied: CopiedParts): string {
  return `Fills ${listWords(["the dates", ...copiedItems(copied)])} from ${fromLabel}, with the dates moved to ${termLabel}. Reviewers and tested emails aren’t copied. Nobody is emailed.`;
}
