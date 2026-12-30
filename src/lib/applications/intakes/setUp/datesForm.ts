import { londonWallClockOf, londonWallClockToInstant } from "@/lib/courses/weekPlan";
import { WEEK1_CANNOT_CLEAR } from "../dayOrder";
import { DEFAULT_CLOSE_TIME, DEFAULT_OPEN_TIME } from "../formState";
import {
  INTAKE_LIMITS,
  MIN_TAUGHT_WEEKS,
  WEEKS_RANGE,
  type IntakeApplications,
  type PhaseColour,
  type TimelinePhase,
  type TimelineWeek,
} from "../model";
import { partsOf, type SetUpView } from "./model";

/**
 * AN INTAKE'S DATES AND WEEKS AS A FORM HOLDS THEM, and the change it sends.
 * The Settings tab's Dates card and the guided page's Dates step hold the
 * same form, so the two say and send the same.
 *
 * An instant (when applications open, apply by, when they close) is entered
 * as a London day and time and sent as an ISO instant; a civil date (decisions
 * by, groups go out, week 1) is entered and sent as a day. Nothing reads the
 * browser's own zone.
 *
 * THE WEEKS are parts: runs of weeks in one phase, each with a session each
 * week or none, in order from week 1. The form keeps each week's title and
 * summary (the public page's) by its number, and a week before week 1 as it
 * is, and sends the timeline they make with the run's week plan made from it
 * (`writeWeekPlan`) whenever the parts differ from the STORED timeline's: an
 * intake whose weeks are only on its run's plan is shown them as a part, and
 * its first save stores them.
 *
 * NOTHING TYPED IS CHANGED QUIETLY. A box holding what the form cannot take
 * (a count of weeks outside the course's range, a part's weeks that are not a
 * whole number from 1, a date box with half a date in it, week 1 emptied once
 * it is set) keeps what was typed, and the save is refused with a line saying
 * what is wanted, never cut to fit or dropped.
 *
 * Pure, and safe in a browser.
 */

export type FormPart = { id: string; name: string; colour: PhaseColour; weeks: number; sessions: boolean };

export type DatesForm = {
  opensDay: string;
  opensTime: string;
  applyByDay: string;
  applyByTime: string;
  closesDay: string;
  closesTime: string;
  resultsBy: string;
  groupsOut: string;
  week1: string;
  parts: FormPart[];
  /** What the weeks box holds while it is not a count the course can run for; null while it shows the parts' total. */
  weeksTyped: string | null;
  /** What a part's weeks box holds while it is not a whole number of weeks from 1, by the part's id. */
  partWeeksTyped: Record<string, string>;
  /** The date boxes holding something that is not a whole date (half a date typed), by the field's key. */
  unreadable: string[];
};

/** The time applications close on the day rolling applications end, when only the day was entered. */
export const DEFAULT_ROLLING_END_TIME = "17:00";

/** The names two parts are given when nobody has named them yet. */
export const TAUGHT_WEEKS = "Taught weeks";
export const PROJECT_WEEKS = "Project weeks";

function clockOf(iso: string | null): { day: string; time: string } | null {
  if (!iso) return null;
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  const wall = londonWallClockOf(at);
  return { day: wall.dateKey, time: wall.hhmm };
}

/** The parts a stored timeline makes, as the form holds them: what a save's weeks are compared with. */
export function storedParts(stored: { phases: readonly TimelinePhase[]; weeks: readonly TimelineWeek[] }): FormPart[] {
  return partsOf(stored).map((part, index) => ({
    id: part.id || `part-${index + 1}`,
    name: part.name,
    colour: part.colour,
    weeks: part.to - part.from + 1,
    sessions: part.sessions,
  }));
}

/** The form for an intake as it is stored. An intake with no weeks yet starts with one part of the run's taught weeks, or none. */
export function datesFormOf(view: Pick<SetUpView, "opensAt" | "applyBy" | "rollingEndsAt" | "resultsBy" | "groupsOutOn" | "week1" | "timeline" | "plan">): DatesForm {
  const opens = clockOf(view.opensAt);
  const closes = clockOf(view.applyBy);
  const ends = clockOf(view.rollingEndsAt);
  const parts = storedParts(view.timeline);
  if (parts.length === 0) {
    const taught = (view.plan ?? []).filter((slot) => slot.kind === "week").length;
    if (taught > 0) parts.push({ id: "taught-weeks", name: TAUGHT_WEEKS, colour: "programme", weeks: taught, sessions: true });
  }
  return {
    opensDay: opens?.day ?? "",
    opensTime: opens?.time ?? DEFAULT_OPEN_TIME,
    applyByDay: closes?.day ?? "",
    applyByTime: closes?.time ?? DEFAULT_CLOSE_TIME,
    closesDay: ends?.day ?? "",
    closesTime: ends?.time ?? DEFAULT_ROLLING_END_TIME,
    resultsBy: view.resultsBy ?? "",
    groupsOut: view.groupsOutOn ?? "",
    week1: view.week1 ?? "",
    parts,
    weeksTyped: null,
    partWeeksTyped: {},
    unreadable: [],
  };
}

/** How many weeks the parts make. */
export function totalWeeks(parts: readonly FormPart[]): number {
  return parts.reduce((sum, part) => sum + part.weeks, 0);
}

/** The first and last week of each part, in order. */
export function spansOf(parts: readonly FormPart[]): { from: number; to: number }[] {
  let next = 1;
  return parts.map((part) => {
    const span = { from: next, to: next + part.weeks - 1 };
    next += part.weeks;
    return span;
  });
}

/** A count of weeks the course can run for: a whole number from 1 to the most. */
export function isWeeksCount(n: number): boolean {
  return Number.isInteger(n) && n >= MIN_TAUGHT_WEEKS && n <= INTAKE_LIMITS.maxTimelineWeeks;
}

/**
 * The form after the weeks box changes to `text`: a count the course can run
 * for sets the parts' total; anything else is kept as typed, the parts left
 * as they were, for the save to refuse.
 */
export function withWeeksTyped(form: DatesForm, text: string): DatesForm {
  const n = Number(text);
  if (text.trim() !== "" && isWeeksCount(n)) return { ...form, parts: withTotal(form.parts, n), weeksTyped: null };
  return { ...form, weeksTyped: text };
}

/** The form after a part's weeks box changes to `text`: a whole number from 1 is its weeks; anything else is kept as typed. */
export function withPartWeeksTyped(form: DatesForm, id: string, text: string): DatesForm {
  const n = Number(text);
  const rest = Object.fromEntries(Object.entries(form.partWeeksTyped).filter(([key]) => key !== id));
  if (text.trim() !== "" && Number.isInteger(n) && n >= 1) {
    return { ...form, parts: form.parts.map((part) => (part.id === id ? { ...part, weeks: n } : part)), partWeeksTyped: rest };
  }
  return { ...form, partWeeksTyped: { ...rest, [id]: text } };
}

/** The date boxes of the form, by the key that holds each. */
export type DateKey = "opensDay" | "applyByDay" | "closesDay" | "resultsBy" | "groupsOut" | "week1";

/** The form after a date box changes: its value, and whether it holds half a date the browser could not read. */
export function withDateTyped(form: DatesForm, key: DateKey, value: string, unreadable: boolean): DatesForm {
  const others = form.unreadable.filter((each) => each !== key);
  return { ...form, [key]: value, unreadable: unreadable ? [...others, key] : others };
}

/** The parts with the total set to `count`: the last part grows or shrinks, and parts left with no week go. */
export function withTotal(parts: readonly FormPart[], count: number): FormPart[] {
  const wanted = Math.max(0, Math.floor(count));
  const out = parts.map((part) => ({ ...part }));
  if (out.length === 0) return wanted > 0 ? [{ id: "taught-weeks", name: TAUGHT_WEEKS, colour: "programme", weeks: wanted, sessions: true }] : [];
  let diff = wanted - totalWeeks(out);
  while (diff !== 0 && out.length > 0) {
    const last = out[out.length - 1];
    if (diff > 0) {
      last.weeks += diff;
      diff = 0;
    } else {
      const take = Math.min(last.weeks, -diff);
      last.weeks -= take;
      diff += take;
      if (last.weeks === 0) out.pop();
    }
  }
  return out;
}

/** A part added at the end: a week of project work with no session, under an id no part has. */
export function withPartAdded(parts: readonly FormPart[]): FormPart[] {
  const taken = new Set(parts.map((part) => part.id));
  let n = parts.length + 1;
  while (taken.has(`part-${n}`)) n += 1;
  return [...parts.map((part) => ({ ...part })), { id: `part-${n}`, name: PROJECT_WEEKS, colour: "second", weeks: 1, sessions: false }];
}

/** The timeline the parts make: each week numbered in turn in its part's phase, keeping each number's title and summary, and a week 0 as it was. */
export function timelineOfParts(
  parts: readonly FormPart[],
  stored: { phases: readonly TimelinePhase[]; weeks: readonly TimelineWeek[] },
): { phases: (Omit<TimelinePhase, "sessions"> & { sessions: "weekly" | "none" })[]; weeks: TimelineWeek[] } {
  const phases = parts.map((part) => ({ id: part.id, name: part.name.trim(), colour: part.colour, sessions: part.sessions ? ("weekly" as const) : ("none" as const) }));
  const weeks: TimelineWeek[] = [];
  const nought = stored.weeks.find((week) => week.number === 0);
  if (nought) weeks.push({ ...nought, phaseId: nought.phaseId && phases.some((phase) => phase.id === nought.phaseId) ? nought.phaseId : null });
  for (const [index, span] of spansOf(parts).entries()) {
    for (let number = span.from; number <= span.to; number += 1) {
      const kept = stored.weeks.find((week) => week.number === number);
      weeks.push({ number, title: kept?.title ?? "", phaseId: parts[index].id, summary: kept?.summary ?? "" });
    }
  }
  return { phases, weeks };
}

export type DatesBody = { ok: true; body: Record<string, unknown> } | { ok: false; error: string };

export const DATES_NOT_REAL = "Give the dates and times as real ones.";
export const NAME_EVERY_PART = "Give every part of the weeks a name.";
export const PART_WEEKS = "Give every part of the weeks a whole number of weeks, 1 or more.";
export const PART_NAME_TOO_LONG = `A part’s name is at most ${INTAKE_LIMITS.phaseName} characters.`;
export { WEEKS_RANGE, WEEK1_CANNOT_CLEAR };

/**
 * What to send for the form: only the fields that differ from `from`; the
 * weeks (with the run's plan made from them) whenever they differ from the
 * stored timeline's, so a first save stores weeks the form was only shown
 * from the run's plan, and also whenever the run's plan (`plan`) has no
 * taught week while the form has some, so weeks a new intake took from its
 * course page reach the plan on the first save (never merely because a plan
 * with weeks has another count, which could take off weeks nobody touched);
 * week 1 never while it is fixed; and the dates' mark that somebody has said
 * they are right, always: saving the dates is saying so.
 *
 * `plan` is the run's plan, or null when it is not to be written by a save
 * that did not change the weeks: no run, or its groups have gone out (its
 * plan is read only then).
 */
export function datesBody(
  form: DatesForm,
  from: DatesForm,
  stored: { phases: readonly TimelinePhase[]; weeks: readonly TimelineWeek[] },
  week1Fixed: boolean,
  plan: SetUpView["plan"] = null,
): DatesBody {
  // What a box holds that the form cannot take is refused, never cut or dropped.
  if (form.unreadable.length > 0) return { ok: false, error: DATES_NOT_REAL };
  if (form.weeksTyped !== null && !(form.weeksTyped.trim() === "" && totalWeeks(form.parts) === 0)) return { ok: false, error: WEEKS_RANGE };
  if (Object.keys(form.partWeeksTyped).length > 0) return { ok: false, error: PART_WEEKS };
  const body: Record<string, unknown> = {};
  const instant = (day: string, time: string, fallback: string) => (day ? londonWallClockToInstant(day, time || fallback).toISOString() : null);
  try {
    if (form.opensDay !== from.opensDay || form.opensTime !== from.opensTime) body.opensAt = instant(form.opensDay, form.opensTime, DEFAULT_OPEN_TIME);
    if (form.applyByDay !== from.applyByDay || form.applyByTime !== from.applyByTime) {
      body.applyBy = instant(form.applyByDay, form.applyByTime, DEFAULT_CLOSE_TIME);
    }
    if (form.closesDay !== from.closesDay || form.closesTime !== from.closesTime) {
      body.rollingEndsAt = instant(form.closesDay, form.closesTime, DEFAULT_ROLLING_END_TIME);
    }
  } catch {
    return { ok: false, error: DATES_NOT_REAL };
  }
  if (form.resultsBy !== from.resultsBy) body.resultsBy = form.resultsBy || null;
  if (form.groupsOut !== from.groupsOut) body.groupsOutOn = form.groupsOut || null;
  if (!week1Fixed && form.week1 !== from.week1) {
    // A first day, once set, is changed and never cleared: an emptied box refuses the whole save, in the writer's words.
    if (!form.week1) return { ok: false, error: WEEK1_CANNOT_CLEAR };
    body.week1 = form.week1;
  }
  const planHasNoWeeks = plan !== null && !plan.some((slot) => slot.kind === "week");
  if (JSON.stringify(form.parts) !== JSON.stringify(storedParts(stored)) || (planHasNoWeeks && form.parts.length > 0)) {
    if (form.parts.some((part) => !part.name.trim())) return { ok: false, error: NAME_EVERY_PART };
    if (form.parts.some((part) => part.name.trim().length > INTAKE_LIMITS.phaseName)) return { ok: false, error: PART_NAME_TOO_LONG };
    if (!isWeeksCount(totalWeeks(form.parts))) return { ok: false, error: WEEKS_RANGE };
    body.timeline = timelineOfParts(form.parts, stored);
    body.writeWeekPlan = true;
  }
  body.checked = { dates: true };
  return { ok: true, body };
}

/**
 * WHICH APPLICATION DATES ONLY AN ADMIN MAY CHANGE NOW. Opening applications
 * and closing them are an admin's, and a date can do either: so once an
 * intake switched open has opened (its opening day has passed, or it has
 * none, so it opened at the switch) its opening day is an admin's, and once
 * the day rolling applications end has passed that day is an admin's. The
 * writer refuses a lead the same, and also a new end at or before now and,
 * on an intake switched open, a new opening day at or before now, which would
 * close or open applications at once (`updateIntake`).
 */
export function datesOnlyAnAdminChanges(
  intake: { applications: IntakeApplications; opensAt: string | null; rollingEndsAt: string | null },
  now: Date,
): { opens: boolean; closes: boolean } {
  const passed = (iso: string | null) => iso !== null && new Date(iso).getTime() <= now.getTime();
  return {
    opens: intake.applications === "open" && (intake.opensAt === null || passed(intake.opensAt)),
    closes: passed(intake.rollingEndsAt),
  };
}
