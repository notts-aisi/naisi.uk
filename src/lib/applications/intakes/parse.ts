import { isValidDateKey } from "@/lib/courses/weekPlan";
import { ADMISSION_ROUND_FIELD_LIMITS } from "@/lib/firestore/admissionRounds";
import { APPLICATION_LIMITS } from "../model";
import { isId } from "../normalise";
import {
  CHECKED_STEPS,
  INTAKE_APPLICATION_STATES,
  FIRST_TIMELINE_WEEK,
  INTAKE_LIMITS,
  JOIN_MODES,
  MIN_TAUGHT_WEEKS,
  PHASE_COLOURS,
  WEEKS_RANGE,
  PHASE_SESSIONS,
  SESSIONS_MODES,
  type CheckedStep,
  type IntakeApplications,
  type JoinMode,
  type PhaseColour,
  type PhaseSessions,
  type SessionsMode,
  type TimelineWeek,
} from "./model";

/**
 * Reading the two requests that make a per-course term and add a course to
 * one. Pure: a route hands over the body it was sent, and is given the value
 * to write or the sentence to refuse it with. Nothing here reads a document.
 */

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

function asBody(raw: unknown): Record<string, unknown> | null {
  return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
}

/** A new term: its name and its first and last day. */
export type NewTerm = { label: string; startsOn: string; endsOn: string };

export const NAME_THE_TERM = "Give the term a name, like Spring 2027.";
export const TERM_DAYS = "Give the term its first and last day as real calendar dates.";
export const TERM_DAYS_ORDER = "The term's last day has to come after its first.";

export function parseNewTerm(raw: unknown): Parsed<NewTerm> {
  const body = asBody(raw);
  if (!body || typeof body.label !== "string" || !body.label.trim()) return fail(NAME_THE_TERM);
  const label = body.label.trim();
  const max = ADMISSION_ROUND_FIELD_LIMITS.label;
  if (label.length > max) {
    const over = label.length - max;
    return fail(`The name is ${over} character${over === 1 ? "" : "s"} over its limit of ${max}.`);
  }
  const { startsOn, endsOn } = body;
  if (typeof startsOn !== "string" || !isValidDateKey(startsOn)) return fail(TERM_DAYS);
  if (typeof endsOn !== "string" || !isValidDateKey(endsOn)) return fail(TERM_DAYS);
  if (endsOn <= startsOn) return fail(TERM_DAYS_ORDER);
  return { ok: true, value: { label, startsOn, endsOn } };
}

/**
 * A course to add to a term, and whether to start from the questions its
 * last intake asked.
 */
export type AddCourse = { courseId: string; startFromLastIntake: boolean };

export const NAME_THE_COURSE = "Choose the course to add.";

export function parseAddCourse(raw: unknown): Parsed<AddCourse> {
  const body = asBody(raw);
  if (!body || !isId(body.courseId)) return fail(NAME_THE_COURSE);
  if (body.startFromLastIntake !== undefined && typeof body.startFromLastIntake !== "boolean") {
    return fail("Say yes or no to starting from the last intake's questions.");
  }
  return { ok: true, value: { courseId: body.courseId, startFromLastIntake: body.startFromLastIntake === true } };
}

// ---------------------------------------------------------------------------
// An intake's configuration
// ---------------------------------------------------------------------------

/** The most places an intake may offer, as the combined form's programme reads them. */
export const MAX_PLACES = 10_000;

/**
 * A phase as a request sends it. `sessions` is said, or left out: a phase
 * sent without it keeps what its stored phase of the same id says (the
 * timeline card on the course's page knows nothing of it), and a new one has
 * a session each week.
 */
export type ParsedPhase = { id: string; name: string; colour: PhaseColour; sessions?: PhaseSessions };

/** The timeline as a request sends it. */
export type ParsedTimeline = { phases: ParsedPhase[]; weeks: TimelineWeek[] };

/**
 * What a request changes about one intake. Every key is optional and one has
 * to be there: a key that is absent is left as it is, and a key that is
 * `null` clears a date, the places, the people in a group or the lead.
 *
 * `opensAt`, `applyBy` and `rollingEndsAt` are instants (what the browser
 * worked out from London time); `resultsBy`, `week1`, `groupsOutOn` and
 * `offerReplyBy` are civil dates. `checked` marks a step right (`true`) or not yet (`false`).
 * `takeOff` takes the course off its term. `writeWeekPlan` writes the run's
 * week plan from the timeline sent beside it.
 */
export type IntakeChange = {
  opensAt?: Date | null;
  applyBy?: Date | null;
  resultsBy?: string | null;
  week1?: string | null;
  groupsOutOn?: string | null;
  rollingEndsAt?: Date | null;
  places?: number | null;
  peoplePerGroup?: number | null;
  sessionsMode?: SessionsMode;
  joinMode?: JoinMode;
  leadUid?: string | null;
  /**
   * Beside `leadUid` only: the lead the page showed when the lead was changed
   * or cleared (null: it showed none). The writer refuses, writing nothing,
   * when the stored lead is no longer that one, so a page that is out of date
   * never replaces or clears a lead it did not show. Every screen that sends
   * `leadUid` sends it (`tests/intake-leads.test.mjs`). An admin's alone.
   */
  wasLead?: string | null;
  /**
   * ONE lead added: beside the lead as a co-lead (`coLeadUids`), or as the
   * lead when the intake has none. Never a whole list: the writer applies it to the list its
   * own transaction reads, so a screen that is out of date can never put back
   * a lead somebody has since taken off. An admin's alone; the writer holds the
   * new lead's account to the lead's bar and refuses a fifth lead.
   */
  addLead?: string;
  /**
   * ONE lead taken off, the lead or a co-lead, applied to the list the
   * writer's transaction reads; when it is the lead, the first co-lead who
   * still meets the lead's bar moves up. Somebody who is not a lead changes
   * nothing. An admin's alone.
   */
  takeOffLead?: string;
  applications?: IntakeApplications;
  timeline?: ParsedTimeline;
  writeWeekPlan?: true;
  checked?: Partial<Record<CheckedStep, boolean>>;
  /** The day offers sent from now ask to be answered by, a civil date, or null to ask for none. Set on Ready to send. */
  offerReplyBy?: string | null;
  takeOff?: true;
  /**
   * The term's other intakes a place on this one may be held beside, as the
   * whole list of ticks (empty for none). An admin's alone; the writer checks
   * each is another intake of this term and writes the list on both sides.
   */
  heldAlongside?: string[];
  /**
   * The intake this one is being started from. Never read from a request:
   * only the start-from writer (`./setUp/startFrom.ts`) sets it, beside the
   * values it copied.
   */
  startedFrom?: { termId: string; intakeId: string };
};

/**
 * The keys only an admin may send. Everything else in a change (dates,
 * places, people in a group, sessions, the two checked marks, the weeks) is
 * an admin's or the intake's lead's.
 */
export const ADMIN_ONLY_KEYS = ["leadUid", "wasLead", "addLead", "takeOffLead", "joinMode", "applications", "takeOff", "startedFrom", "heldAlongside"] as const satisfies readonly (keyof IntakeChange)[];

export const SAY_WHAT_CHANGES = "Say what to change about this intake.";
export const NOT_AN_INSTANT = "Give the date and time as a real date and time.";
export const NOT_A_DAY = "Give the day as a real calendar date.";
export const NOT_PLACES = `Places is a whole number from 0 to ${MAX_PLACES}, or empty for no limit.`;
export const NOT_A_JOIN_MODE = "People join by the application form or by invitation.";
export const NOT_A_LEAD = "Choose the lead from the list.";
export const ONE_LEAD_CHANGE = "Change one lead at a time.";
/** The writer's refusal when the lead a page showed is no longer the stored one, in the house's words for a page out of date. */
export const LEAD_CHANGED_SINCE = "The lead has changed since this page loaded. Reload and try again.";
export const TOO_MANY_LEADS = `An intake has ${INTAKE_LIMITS.maxCoLeads + 1} leads at the most. Take one off first.`;
export const INSTANT_RANGE = "Give a date and time between 2020 and 2100.";
export const NOT_A_SWITCH = "Applications are a draft, open or closed.";
export const NOT_A_TIMELINE = "Send the timeline as its phases and its weeks.";
export const NOT_PEOPLE_PER_GROUP =
  `People in a group is a whole number from ${INTAKE_LIMITS.minPeoplePerGroup} to ${INTAKE_LIMITS.maxPeoplePerGroup}, or empty.`;
export const NOT_A_SESSIONS_MODE = "Sessions are in person, online, or either.";
export const NOT_A_CHECK = "Say which step is right, as yes or no.";
export const NOT_TAKE_OFF = "Taking a course off its term is said as yes.";
export const NOT_ALONGSIDE = "Choose the courses this one can be held alongside from the term's list.";
export const WEEK_PLAN_NEEDS_TIMELINE = "Send the weeks with the plan they make.";
/** An apply-by day at or before the opening, in the two labels the Dates fields carry ("Applications open", "Apply by"). */
export const APPLY_BY_AFTER_OPEN = "Apply by has to come after applications open.";

/** How many taught weeks (numbered 1 and up) a timeline as sent holds, or null when it is not a timeline's shape. */
function taughtWeeksSent(raw: unknown): number | null {
  const body = asBody(raw);
  if (!body || !Array.isArray(body.weeks)) return null;
  return body.weeks.filter((week) => {
    const number = asBody(week)?.number;
    return typeof number === "number" && number >= 1;
  }).length;
}

/** The page's timeline, read the way its normaliser limits it, except that a limit refuses here and never cuts. */
export function parseTimeline(raw: unknown): Parsed<ParsedTimeline> {
  const body = asBody(raw);
  if (!body || !Array.isArray(body.phases) || !Array.isArray(body.weeks)) return fail(NOT_A_TIMELINE);
  if (body.phases.length > INTAKE_LIMITS.maxPhases) {
    return fail(`A timeline has at most ${INTAKE_LIMITS.maxPhases} phases.`);
  }
  if (body.weeks.length > INTAKE_LIMITS.maxTimelineWeeks) {
    return fail(`A timeline has at most ${INTAKE_LIMITS.maxTimelineWeeks} weeks.`);
  }
  const phases: ParsedPhase[] = [];
  for (const each of body.phases) {
    const phase = asBody(each);
    if (!phase || !isId(phase.id) || phases.some((seen) => seen.id === phase.id)) return fail(NOT_A_TIMELINE);
    const name = typeof phase.name === "string" ? phase.name.trim() : "";
    if (!name) return fail("Give every phase a name.");
    if (name.length > INTAKE_LIMITS.phaseName) {
      return fail(`A phase's name is at most ${INTAKE_LIMITS.phaseName} characters.`);
    }
    if (!PHASE_COLOURS.includes(phase.colour as PhaseColour)) return fail("A phase is in the course's colour or the second colour.");
    if (phase.sessions !== undefined && !PHASE_SESSIONS.includes(phase.sessions as PhaseSessions)) {
      return fail("A phase's weeks have a session each week, or none.");
    }
    phases.push({
      id: phase.id,
      name,
      colour: phase.colour as PhaseColour,
      ...(phase.sessions !== undefined ? { sessions: phase.sessions as PhaseSessions } : {}),
    });
  }
  const weeks: TimelineWeek[] = [];
  for (const each of body.weeks) {
    const week = asBody(each);
    if (!week) return fail(NOT_A_TIMELINE);
    const number = week.number;
    if (typeof number !== "number" || !Number.isInteger(number) || number < FIRST_TIMELINE_WEEK || number > INTAKE_LIMITS.maxTimelineWeeks) {
      return fail(`A week's number is from ${FIRST_TIMELINE_WEEK} to ${INTAKE_LIMITS.maxTimelineWeeks}.`);
    }
    if (weeks.some((seen) => seen.number === number)) return fail(`Week ${number} is on the timeline twice.`);
    const title = typeof week.title === "string" ? week.title.trim() : "";
    const summary = typeof week.summary === "string" ? week.summary.trim() : "";
    if (title.length > INTAKE_LIMITS.weekTitle) {
      return fail(`Week ${number}'s title is at most ${INTAKE_LIMITS.weekTitle} characters.`);
    }
    if (summary.length > INTAKE_LIMITS.weekSummary) {
      return fail(`Week ${number}'s summary is at most ${INTAKE_LIMITS.weekSummary} characters.`);
    }
    const phaseId = week.phaseId === null || week.phaseId === undefined ? null : week.phaseId;
    if (phaseId !== null && (typeof phaseId !== "string" || !phases.some((phase) => phase.id === phaseId))) {
      return fail(`Week ${number} is in a phase that is not on the timeline.`);
    }
    weeks.push({ number, title, phaseId, summary });
  }
  weeks.sort((a, b) => a.number - b.number);
  return { ok: true, value: { phases, weeks } };
}

export function parseIntakeChange(raw: unknown): Parsed<IntakeChange> {
  const body = asBody(raw);
  if (!body) return fail(SAY_WHAT_CHANGES);
  const change: IntakeChange = {};
  for (const key of ["opensAt", "applyBy"] as const) {
    if (!(key in body)) continue;
    const value = body[key];
    if (value === null) {
      change[key] = null;
      continue;
    }
    const at = typeof value === "string" ? new Date(value) : null;
    if (!at || Number.isNaN(at.getTime())) return fail(NOT_AN_INSTANT);
    if (at.getUTCFullYear() < 2020 || at.getUTCFullYear() > 2100) return fail(INSTANT_RANGE);
    change[key] = at;
  }
  if ("rollingEndsAt" in body) {
    const value = body.rollingEndsAt;
    if (value === null) change.rollingEndsAt = null;
    else {
      const at = typeof value === "string" ? new Date(value) : null;
      if (!at || Number.isNaN(at.getTime())) return fail(NOT_AN_INSTANT);
      if (at.getUTCFullYear() < 2020 || at.getUTCFullYear() > 2100) return fail(INSTANT_RANGE);
      change.rollingEndsAt = at;
    }
  }
  for (const key of ["resultsBy", "week1", "groupsOutOn", "offerReplyBy"] as const) {
    if (!(key in body)) continue;
    const value = body[key];
    if (value === null) {
      change[key] = null;
      continue;
    }
    if (typeof value !== "string" || !isValidDateKey(value)) return fail(NOT_A_DAY);
    change[key] = value;
  }
  if ("places" in body) {
    const value = body.places;
    if (value === null) change.places = null;
    else if (typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= MAX_PLACES) change.places = value;
    else return fail(NOT_PLACES);
  }
  if ("peoplePerGroup" in body) {
    const value = body.peoplePerGroup;
    if (value === null) change.peoplePerGroup = null;
    else if (
      typeof value === "number" &&
      Number.isInteger(value) &&
      value >= INTAKE_LIMITS.minPeoplePerGroup &&
      value <= INTAKE_LIMITS.maxPeoplePerGroup
    ) {
      change.peoplePerGroup = value;
    } else return fail(NOT_PEOPLE_PER_GROUP);
  }
  if ("sessionsMode" in body) {
    if (!SESSIONS_MODES.includes(body.sessionsMode as SessionsMode)) return fail(NOT_A_SESSIONS_MODE);
    change.sessionsMode = body.sessionsMode as SessionsMode;
  }
  if ("checked" in body) {
    const checked = asBody(body.checked);
    if (!checked) return fail(NOT_A_CHECK);
    const marks: Partial<Record<CheckedStep, boolean>> = {};
    for (const [key, value] of Object.entries(checked)) {
      if (!CHECKED_STEPS.includes(key as CheckedStep) || typeof value !== "boolean") return fail(NOT_A_CHECK);
      marks[key as CheckedStep] = value;
    }
    if (Object.keys(marks).length === 0) return fail(NOT_A_CHECK);
    change.checked = marks;
  }
  if ("takeOff" in body) {
    if (body.takeOff !== true) return fail(NOT_TAKE_OFF);
    change.takeOff = true;
  }
  if ("heldAlongside" in body) {
    const value = body.heldAlongside;
    if (!Array.isArray(value) || value.length > APPLICATION_LIMITS.maxProgrammes) return fail(NOT_ALONGSIDE);
    const ids: string[] = [];
    for (const each of value) {
      if (!isId(each) || ids.includes(each)) return fail(NOT_ALONGSIDE);
      ids.push(each);
    }
    change.heldAlongside = ids;
  }
  if ("joinMode" in body) {
    if (!JOIN_MODES.includes(body.joinMode as JoinMode)) return fail(NOT_A_JOIN_MODE);
    change.joinMode = body.joinMode as JoinMode;
  }
  if ("leadUid" in body) {
    const value = body.leadUid;
    if (value === null) change.leadUid = null;
    else if (isId(typeof value === "string" ? value.trim() : null)) change.leadUid = (value as string).trim();
    else return fail(NOT_A_LEAD);
  }
  // The lead the page showed, beside a change of the lead alone.
  if ("wasLead" in body) {
    const value = body.wasLead;
    if (!("leadUid" in body)) return fail(NOT_A_LEAD);
    if (value === null) change.wasLead = null;
    else if (isId(typeof value === "string" ? value.trim() : null)) change.wasLead = (value as string).trim();
    else return fail(NOT_A_LEAD);
  }
  // One lead added or one taken off, by id: never a list.
  for (const key of ["addLead", "takeOffLead"] as const) {
    if (!(key in body)) continue;
    const value = body[key];
    const id = typeof value === "string" ? value.trim() : null;
    if (!isId(id)) return fail(NOT_A_LEAD);
    change[key] = id as string;
  }
  if ([change.leadUid !== undefined, change.addLead !== undefined, change.takeOffLead !== undefined].filter(Boolean).length > 1) {
    return fail(ONE_LEAD_CHANGE);
  }
  if ("applications" in body) {
    if (!INTAKE_APPLICATION_STATES.includes(body.applications as IntakeApplications)) return fail(NOT_A_SWITCH);
    change.applications = body.applications as IntakeApplications;
  }
  // A change that writes the week plan holds the course to its range of weeks, said in the Dates step's
  // own sentence, before the timeline is read for its other limits: never cut, never written empty.
  const planWeeks = body.writeWeekPlan === true ? taughtWeeksSent(body.timeline) : null;
  if (planWeeks !== null && planWeeks > INTAKE_LIMITS.maxTimelineWeeks) return fail(WEEKS_RANGE);
  if ("timeline" in body) {
    const timeline = parseTimeline(body.timeline);
    if (!timeline.ok) return timeline;
    change.timeline = timeline.value;
  }
  if ("writeWeekPlan" in body) {
    if (body.writeWeekPlan !== true || !change.timeline) return fail(WEEK_PLAN_NEEDS_TIMELINE);
    if (change.timeline.weeks.filter((week) => week.number >= 1).length < MIN_TAUGHT_WEEKS) return fail(WEEKS_RANGE);
    change.writeWeekPlan = true;
  }
  if (Object.keys(change).length === 0) return fail(SAY_WHAT_CHANGES);
  if (change.opensAt && change.applyBy && change.applyBy.getTime() <= change.opensAt.getTime()) {
    return fail(APPLY_BY_AFTER_OPEN);
  }
  return { ok: true, value: change };
}
