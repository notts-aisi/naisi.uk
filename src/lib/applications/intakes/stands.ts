import { londonClockLabel, londonDayLabel } from "@/lib/courses/londonLabels";
import { isValidDateKey, lastTaughtWeek, londonDateKey, londonWallClockOf, weekOpensOn, type WeekPlanEntry } from "@/lib/courses/weekPlan";
import { formatRunStartShort } from "@/lib/courses/window";
import { COURSE_RUN_STATUS_LABEL } from "@/lib/firestore/courses";
import type { IntakeStatus, JoinMode } from "./model";
import { STATUS_WORDS } from "./words";

/**
 * WHERE AN INTAKE STANDS, worked out from its dates, its switch and its
 * records at the moment it is read, and never typed or stored: the stage it
 * is at, the line of milestones its home draws, and the line its head says
 * on every page of the intake.
 *
 * Pure: no reads, and no clock but the one passed. The server reads the facts
 * (`./home/standing.ts`); this file only says what they mean.
 *
 * THE STAGES, in the order an intake meets them. Exactly one is "now":
 *
 *  - `setting-up`: applications are not switched on yet, or their opening day
 *    is still ahead. For a course joined by invitation, until the first
 *    invitation is sent or the run has a group.
 *  - `applying`: switched on, open, and its apply-by day not passed.
 *  - `rolling`: past the apply-by day and still switched on, until the day the
 *    early decisions are promised by has passed. With no such day set, until
 *    a place has been sent or the run has a group, as a closed intake is told.
 *  - `closed`: applications are closed (switched off, or a stored date
 *    nobody can read, `../view.ts`) and nothing has been sent and the run has
 *    no group yet.
 *  - `placing`: from then (or once applications are switched off with a place
 *    sent) until the run's groups have gone out.
 *  - `groups-out`: the groups have gone out, and week 1 is still ahead.
 *  - `weeks`: a week of the run's plan is under way.
 *  - `finished`: the run's last session is over.
 *  - `over`: the run is marked completed.
 *
 * Beside them, `cancelled`: the run is marked cancelled. It has no week, and
 * its line says so in the run's own word for it.
 *
 * The run's own records win over the intake's dates once the run is under
 * way, as the run is what people are on. Nothing here locks anything: a
 * milestone being done or to come changes no rule anywhere else.
 *
 * NO DAY NOBODY SET. An intake's run takes its first day from the intake's
 * week 1 when that is saved. A new one is made with none (`addCourseToTerm`
 * in `./write.ts`), but one made before that was given its term's first day,
 * so while the intake has no week 1 the run's calendar is read as no calendar
 * at all (`dated`): no week 1, no week under way, no next week, no last
 * session, never finished by the clock. What the run's records say (its
 * groups, when they went out, its status) is read as ever. A day that is not
 * set is left out of every sentence here, and the milestone line, which staff
 * alone read, says "Not set" where it would say the day.
 *
 * WHERE THE APPLICATIONS STAND is one answer (`applicationsStandOf`), from
 * the intake's worked-out status alone, which the stage, the milestone line,
 * the head's line and a reviewer's head all take, so none of them can say
 * something another does not.
 *
 * Not drawn, because no record says them yet: "Project weeks" (nothing marks a
 * week of the plan as a project week), the setup checklist's count of steps,
 * and when rolling applications close (no day for that is stored).
 */

export type IntakeStage = "setting-up" | "applying" | "rolling" | "closed" | "placing" | "groups-out" | "weeks" | "finished" | "over" | "cancelled";

/** The order of the stages, for "has it got past this one". A cancelled run is in no order: it has no line. */
const STAGE_ORDER: readonly IntakeStage[] = ["setting-up", "applying", "rolling", "closed", "placing", "groups-out", "weeks", "finished", "over"];

/** What the run an intake names says, as this file needs it. */
export type StandsRun = {
  /** The run's first day, "YYYY-MM-DD", or "" for none. */
  startDate: string;
  weekPlan: readonly WeekPlanEntry[];
  /** The day the run says its groups go out ("YYYY-MM-DD"), or null. */
  groupsGoOutOn: string | null;
  /** When Publish last sent the run's groups out, or null while they have not gone. */
  groupsOutAt: Date | null;
  /** How many of the run's groups still meet. */
  groupCount: number;
  /** When the run's last session is: its day, and whether it is over. */
  end: { over: boolean; lastDateKey: string | null };
  /** The run is marked completed. */
  completed: boolean;
  /** The run is marked cancelled. */
  cancelled: boolean;
  /**
   * Where the run's own plan is at the moment read (`programmeWeekNow`, the
   * programme's week on its lead's tabs): before its first week, in a week of
   * it, or after its last. Null for a run with no usable start date.
   */
  current: { phase: "before" | "running" | "after"; weekNumber: number | null; breakLabel: string | null } | null;
};

/** Everything where an intake stands is worked out from. */
export type StandsFacts = {
  status: IntakeStatus;
  joinMode: JoinMode;
  opensAt: Date | null;
  applyBy: Date | null;
  /** A civil date. */
  resultsBy: string | null;
  /** A civil date: the Monday of week 1 as the intake's entry says it. */
  week1: string | null;
  /** When the intake was made (its settings document's `createdAt`). */
  setUpOn: Date | null;
  /** A place or an invitation has been sent on the intake (and not reversed). A place given by hand is neither. */
  offerSent: boolean;
  /**
   * Anybody has been given a place on the intake by any door: an offer or an invitation sent, or a place given by
   * hand. On a course people join by invitation it moves the stage on as a sent invitation does; on a course people
   * apply to it moves nothing (the stage asks `offerSent` there). The tabs read it too: Groups is offered once
   * somebody holds a place to place.
   */
  placeGiven: boolean;
  run: StandsRun | null;
};

/** The week the run is in, when a week of its plan is under way. */
export type StandsWeek = {
  /** The taught week's number, or null in a week off. */
  weekNumber: number | null;
  /** A week off's own name, or null. */
  breakLabel: string | null;
  /** How many taught weeks the plan has. */
  of: number;
};

const day = (key: string | null): string => (key ? (formatRunStartShort(key) ?? "") : "");
const dayOf = (at: Date | null): string => (at ? londonDayLabel(at) : "");

/** What the milestone line says for a day that is not set. Staff alone read the line. */
export const DAY_NOT_SET = "Not set";

/** A civil date that is one. */
const isSet = (key: string | null): key is string => key !== null && isValidDateKey(key);

/** The intake's own week 1 is set. */
function hasWeekOne(facts: Pick<StandsFacts, "week1">): boolean {
  return isSet(facts.week1);
}

/**
 * THE FACTS WITH THE RUN AS THE INTAKE'S OWN WEEK 1 DATES IT. With week 1
 * set, as they are. Without it the run keeps its records and loses its
 * calendar: no first day, no week under way, no last session, and never over
 * by the clock, because every day of that calendar counts from a first day
 * nobody set on the intake.
 */
export function dated(facts: StandsFacts): StandsFacts {
  if (!facts.run || hasWeekOne(facts)) return facts;
  return { ...facts, run: { ...facts.run, startDate: "", current: null, end: { over: false, lastDateKey: null } } };
}

/** The run's taught weeks, lowest first. */
function taughtWeeks(run: StandsRun | null): number[] {
  return run ? run.weekPlan.flatMap((entry) => (entry.kind === "week" ? [entry.weekNumber] : [])).sort((a, b) => a - b) : [];
}

/** Where the run's plan is, as the reader worked it out. Null for a run with no usable start or no taught week. */
function runPhase(run: StandsRun | null, _now: Date) {
  if (!run || !isValidDateKey(run.startDate) || taughtWeeks(run).length === 0) return null;
  return run.current;
}

/** The early decisions' day has passed. */
function earlyDecisionsOut(facts: StandsFacts, now: Date): boolean {
  return isSet(facts.resultsBy) && londonDateKey(now) > facts.resultsBy;
}

/**
 * The early decisions are out: by their day once it has passed, or, with no
 * day set, once a place has been sent or the run has a group, which is what
 * a closed intake is told by too.
 */
function decisionsOut(facts: StandsFacts, now: Date): boolean {
  if (isSet(facts.resultsBy)) return earlyDecisionsOut(facts, now);
  return facts.offerSent || (facts.run?.groupCount ?? 0) > 0;
}

/** Where the applications stand: not open yet, open, past the deadline and still open, or closed. */
export type ApplicationsStand = "not-open" | "open" | "rolling" | "closed";

/** The same words every staff screen says for where an intake stands (`./words.ts`), so the two never drift apart. */
const APPLICATIONS_WORDS: Record<ApplicationsStand, string> = {
  "not-open": STATUS_WORDS.draft,
  open: STATUS_WORDS.open,
  rolling: STATUS_WORDS["past-deadline"],
  closed: STATUS_WORDS.closed,
};

/**
 * WHERE THE APPLICATIONS STAND, AND ITS WORDS: the one answer every head, the
 * stage and the milestone line take. From the worked-out status alone, which
 * already reads the switch, the dates and the term (`../view.ts`): an intake
 * switched off, one taken off its term, one on an archived term and one with
 * a stored date nobody can read are all closed, and say so, whoever reads it.
 * A run under way or finished is shown as closed here too, as a reviewer has
 * always been told.
 */
export function applicationsStandOf(facts: Pick<StandsFacts, "status">): { stand: ApplicationsStand; words: string } {
  const stand: ApplicationsStand =
    facts.status === "draft" ? "not-open" : facts.status === "open" ? "open" : facts.status === "past-deadline" ? "rolling" : "closed";
  return { stand, words: APPLICATIONS_WORDS[stand] };
}

/** WHICH STAGE IS NOW. */
export function stageOf(given: StandsFacts, now: Date): IntakeStage {
  const facts = dated(given);
  const run = facts.run;
  if (run?.cancelled) return "cancelled";
  if (facts.status === "completed" || run?.completed) return "over";
  if (run?.end.over) return "finished";
  const phase = runPhase(run, now);
  if (phase?.phase === "running") return "weeks";
  if (phase?.phase === "after") return "finished";
  if (run?.groupsOutAt) return "groups-out";
  const groups = run?.groupCount ?? 0;
  // A course people join by invitation is placing once anybody holds a place on it: an invitation sent, or a place
  // given by hand. A course people apply to moves on its applications and its offers alone.
  if (facts.joinMode === "invitation") return facts.offerSent || facts.placeGiven || groups > 0 ? "placing" : "setting-up";
  switch (applicationsStandOf(facts).stand) {
    case "not-open":
      return facts.offerSent ? "placing" : "setting-up";
    case "open":
      return "applying";
    case "rolling":
      return decisionsOut(facts, now) ? "placing" : "rolling";
    case "closed":
      return facts.offerSent || groups > 0 ? "placing" : "closed";
  }
}

/**
 * THE WEEK UNDER WAY: the run's own week by its plan and the London date
 * (`currentWeekFor`, read once into the facts), at the `weeks` stage and at
 * no other. A taught week's number, or a week off's name. The head, the
 * milestone line, the sentence, This week and a course's card all take the
 * week from here, so they say the same week.
 */
export function weekOf(given: StandsFacts, now: Date): StandsWeek | null {
  const facts = dated(given);
  if (stageOf(facts, now) !== "weeks") return null;
  const phase = runPhase(facts.run, now);
  if (phase?.phase !== "running") return null;
  return { weekNumber: phase.weekNumber, breakLabel: phase.breakLabel, of: taughtWeeks(facts.run).length };
}

/** A week off's name, as the head and This week say it: its own label, else "A week off". */
export function weekOffWords(week: Pick<StandsWeek, "breakLabel">): string {
  return week.breakLabel?.trim() || "A week off";
}

/**
 * THE NEXT TAUGHT WEEK: the first week of the run's plan that opens after
 * today in London, with its first day ("YYYY-MM-DD"), or null when no taught
 * week is still ahead.
 */
export function nextWeekOf(facts: StandsFacts, now: Date): { weekNumber: number; opensOn: string } | null {
  const run = dated(facts).run;
  if (!run || !isValidDateKey(run.startDate)) return null;
  const today = londonDateKey(now);
  for (const number of taughtWeeks(run)) {
    const opens = weekOpensOn(run, number);
    if (opens && opens > today) return { weekNumber: number, opensOn: opens };
  }
  return null;
}

/** "Week {n} starts on {day}.": the next taught week, for a week with no session. Null when none is ahead. */
export function nextWeekStartsWords(facts: StandsFacts, now: Date): string | null {
  const next = nextWeekOf(facts, now);
  return next ? `Week ${next.weekNumber} starts on ${day(next.opensOn)}.` : null;
}

/**
 * The day week 1 starts: null while the intake's own week 1 is not set,
 * whatever the run's first day says; then the run's own plan's (a week
 * before week 1 moves it on), else the intake's.
 */
export function weekOneDay(facts: StandsFacts): string | null {
  if (!isSet(facts.week1)) return null;
  const run = facts.run;
  const first = taughtWeeks(run)[0];
  const fromRun = run && first !== undefined ? weekOpensOn(run, first) : null;
  return fromRun ?? facts.week1;
}

// ---------------------------------------------------------------------------
// The milestone line
// ---------------------------------------------------------------------------

export type MilestoneKey = "set-up" | "applications-open" | "early-deadline" | "rolling" | "early-decisions" | "groups" | "weeks" | "certificates";

export type MilestoneState = "done" | "now" | "to-come";

/** One milestone as the line draws it. */
export type Milestone = {
  key: MilestoneKey;
  /** "Set up", "Setting up", "Applications open", "Groups out", "Weeks 1 to 8". */
  label: string;
  /** Under the label: a day, "Now", "Now · week {n}", "From {day}", or "" for a milestone whose day is not stored. */
  when: string;
  state: MilestoneState;
  /** What its circle holds: its place in the line, or in the taught weeks the week under way. */
  ring: number;
};

/** What the line adds to a milestone that is now, from records only the home reads. */
export type LineExtras = {
  /** People coming who are in no group yet, while groups are being made. */
  toPlace?: number | null;
};

const past = (now: Date, at: Date | null) => at !== null && now.getTime() > at.getTime();

/** "Weeks 1 to 8", "Week 1", or "Weeks" while the plan has none. */
function weeksLabel(run: StandsRun | null): string {
  const weeks = taughtWeeks(run);
  if (weeks.length === 0) return "Weeks";
  if (weeks.length === 1) return `Week ${weeks[0]}`;
  return `Weeks ${Math.min(...weeks)} to ${Math.max(...weeks)}`;
}

/** The milestone's state by the stage it belongs to: before it, it is to come; at it, now; after it, done. */
function byStage(stage: IntakeStage, own: IntakeStage | readonly IntakeStage[]): MilestoneState {
  const owns = typeof own === "string" ? [own] : own;
  if (owns.includes(stage)) return "now";
  const at = STAGE_ORDER.indexOf(stage);
  return owns.every((each) => STAGE_ORDER.indexOf(each) < at) ? "done" : "to-come";
}

/**
 * EVERY MILESTONE, done, now or to come. A course joined by invitation has no
 * milestones about applications. "Rolling" is on the line only while
 * applications roll in (the applying and rolling stages). Once applications
 * are closed with nothing sent, the applications' milestone is now and says
 * so, in the words the heads use. Where a milestone would say one of the
 * intake's days and that day is not set, it says "Not set" (`DAY_NOT_SET`);
 * with no day for the early decisions, they are done once the stage has
 * moved on to placing people, which is what tells them out. A cancelled run
 * has no line: nothing on it is to come.
 */
export function milestonesOf(given: StandsFacts, now: Date, extras: LineExtras = {}): Milestone[] {
  const facts = dated(given);
  const stage = stageOf(facts, now);
  if (stage === "cancelled") return [];
  const run = facts.run;
  const week = weekOf(facts, now);
  const firstWeek = weekOneDay(facts);
  const lastKey = run?.end.lastDateKey ?? null;
  const lastWeek = run ? lastTaughtWeek(run.weekPlan) : null;
  const out: Omit<Milestone, "ring">[] = [];

  const setUpState = byStage(stage, "setting-up");
  out.push({
    key: "set-up",
    label: setUpState === "now" ? "Setting up" : "Set up",
    when: setUpState === "now" ? "Now" : facts.setUpOn ? dayOf(facts.setUpOn) : "Done",
    state: setUpState,
  });

  if (facts.joinMode !== "invitation") {
    const openState = byStage(stage, "applying");
    out.push(
      stage === "closed"
        ? { key: "applications-open", label: applicationsStandOf(facts).words, when: "Now", state: "now" }
        : {
            key: "applications-open",
            label: "Applications open",
            when: openState === "now" ? "Now" : dayOf(facts.opensAt),
            state: openState,
          },
    );
    const deadlinePassed = past(now, facts.applyBy) || STAGE_ORDER.indexOf(stage) > STAGE_ORDER.indexOf("closed");
    out.push({ key: "early-deadline", label: "Early deadline", when: dayOf(facts.applyBy) || DAY_NOT_SET, state: deadlinePassed ? "done" : "to-come" });
    if (stage === "applying" || stage === "rolling") {
      out.push({
        key: "rolling",
        label: "Rolling",
        when: stage === "rolling" ? "Now" : facts.applyBy ? `After ${dayOf(facts.applyBy)}` : DAY_NOT_SET,
        state: stage === "rolling" ? "now" : "to-come",
      });
    }
    const decided = isSet(facts.resultsBy)
      ? earlyDecisionsOut(facts, now) || STAGE_ORDER.indexOf(stage) > STAGE_ORDER.indexOf("placing")
      : STAGE_ORDER.indexOf(stage) >= STAGE_ORDER.indexOf("placing");
    out.push({ key: "early-decisions", label: "Early decisions", when: day(facts.resultsBy) || DAY_NOT_SET, state: decided ? "done" : "to-come" });
  }

  const groupsState = byStage(stage, "placing");
  const groupsDay = run?.groupsOutAt ? dayOf(run.groupsOutAt) : day(run?.groupsGoOutOn ?? null);
  const groupCount = run?.groupCount ?? 0;
  const groupsWord = `${groupCount} ${groupCount === 1 ? "group" : "groups"}`;
  out.push({
    key: "groups",
    label: groupsState === "now" || facts.joinMode === "invitation" ? "Groups" : "Groups out",
    when:
      groupsState === "now"
        ? extras.toPlace && extras.toPlace > 0
          ? `Now · ${extras.toPlace} to place`
          : "Now"
        : facts.joinMode === "invitation" && groupCount > 0
          ? groupsWord
          : groupsDay || DAY_NOT_SET,
    state: groupsState,
  });

  const weeksState = byStage(stage, ["groups-out", "weeks"]);
  out.push({
    key: "weeks",
    label: weeksLabel(run),
    when:
      stage === "weeks" && week
        ? week.weekNumber !== null
          ? `Now · week ${week.weekNumber}`
          : `Now · ${week.breakLabel?.trim() || "a week off"}`
        : stage === "groups-out"
          ? firstWeek
            ? `Now · from ${day(firstWeek)}`
            : "Now"
          : weeksState === "done"
            ? firstWeek && lastKey
              ? `${day(firstWeek)} to ${day(lastKey)}`
              : "Done"
            : firstWeek
              ? `From ${day(firstWeek)}`
              : DAY_NOT_SET,
    state: weeksState,
  });

  const certificatesState = byStage(stage, "finished");
  out.push({
    key: "certificates",
    label: "Certificates",
    when:
      certificatesState === "now"
        ? "Now"
        : certificatesState === "done"
          ? "Done"
          : lastKey
            ? `After ${day(lastKey)}`
            : lastWeek !== null
              ? `After week ${lastWeek}`
              : "",
    state: certificatesState,
  });

  return doneBeforeNow(out).map((milestone, at) => ({
    ...milestone,
    // In the taught weeks the circle holds the week under way; everywhere else its place in the line.
    ring: milestone.key === "weeks" && stage === "weeks" && week?.weekNumber != null ? week.weekNumber : at + 1,
  }));
}

/**
 * WHAT IS DONE COMES BEFORE WHAT IS NOW. The line is in the order things
 * happen, but applications switched closed are now from the moment they are
 * switched, whatever has already passed by the clock: the early deadline and
 * the early decisions' day can be done while "Applications closed" is now.
 * Each done milestone after the one that is now moves to just before it,
 * keeping the order the done ones were in, so a tick never follows "Now".
 * A line with nothing done after its now one is handed back as it was.
 */
function doneBeforeNow<T extends { state: MilestoneState }>(line: T[]): T[] {
  const nowAt = line.findIndex((milestone) => milestone.state === "now");
  if (nowAt === -1) return line;
  const after = line.slice(nowAt + 1);
  if (!after.some((milestone) => milestone.state === "done")) return line;
  return [
    ...line.slice(0, nowAt),
    ...after.filter((milestone) => milestone.state === "done"),
    line[nowAt],
    ...after.filter((milestone) => milestone.state !== "done"),
  ];
}

// ---------------------------------------------------------------------------
// The head's line
// ---------------------------------------------------------------------------

/** The head's words for how people come to a course joined by invitation, in the place of where its applications stand. */
export const JOINED_BY_INVITATION = "Joined by invitation";

/** What the head says beside the stage, from records the head reads. */
export type HeadExtras = {
  /** Places held, at the rolling stage. */
  held?: number | null;
  /** At the rolling stage, how many applications came by the deadline: with none, there are no early decisions to give a day for. */
  earlyRound?: number | null;
  /** People taking part and the groups they are in, while a week is under way. */
  takingPart?: { people: number; groups: number } | null;
};

/** "{n} places", or null with no number set. */
export function placesWords(places: number | null): string | null {
  if (places === null) return null;
  return `${places} ${places === 1 ? "place" : "places"}`;
}

/**
 * THE HEAD'S WORKED-OUT LINE: the stage in words first ("Applications open",
 * "Week 3 of 8"), then what goes with it. Every page of an intake shares it.
 * Facts whose record is missing are left out, never guessed.
 */
export function headLineOf(given: StandsFacts, places: number | null, now: Date, extras: HeadExtras = {}): string[] {
  const facts = dated(given);
  const stage = stageOf(facts, now);
  const firstWeek = weekOneDay(facts);
  const startsWords = firstWeek ? `Week 1 starts ${day(firstWeek)}` : null;
  const parts: (string | null)[] = [];
  const applications = applicationsStandOf(facts).words;
  switch (stage) {
    case "setting-up":
      // A course people join by invitation never opens to applications: its head says how people join it instead.
      parts.push("Setting up", facts.joinMode === "invitation" ? JOINED_BY_INVITATION : applications, placesWords(places));
      break;
    case "applying":
      parts.push(applications, facts.applyBy ? `Apply by ${dayOf(facts.applyBy)}` : null, placesWords(places));
      break;
    case "closed":
      parts.push(applications, placesWords(places));
      break;
    case "rolling": {
      const held = extras.held ?? null;
      parts.push(
        applications,
        // Nobody applied by the deadline: no early round, so no day it is decided by (as the sentence says).
        isSet(facts.resultsBy) && extras.earlyRound !== 0 ? `Early decisions by ${day(facts.resultsBy)}` : null,
        held === null ? null : places === null ? `${held} ${held === 1 ? "place" : "places"} offered` : `${held} of ${places} places offered`,
      );
      break;
    }
    case "placing": {
      const goesOut = facts.run?.groupsGoOutOn ?? null;
      parts.push("Placing people in groups", isSet(goesOut) ? `Groups go out on ${day(goesOut)}` : null, startsWords);
      break;
    }
    case "groups-out":
      parts.push("Groups have gone out", startsWords);
      break;
    case "weeks": {
      const week = weekOf(facts, now);
      const taking = extras.takingPart ?? null;
      parts.push(
        week && week.weekNumber !== null ? `Week ${week.weekNumber} of ${week.of}` : weekOffWords({ breakLabel: week?.breakLabel ?? null }),
        taking ? `${taking.people} ${taking.people === 1 ? "person" : "people"} in ${taking.groups} ${taking.groups === 1 ? "group" : "groups"}` : null,
      );
      break;
    }
    case "finished": {
      const last = facts.run?.end.lastDateKey ?? null;
      parts.push(last ? `Finished on ${day(last)}` : "Finished");
      break;
    }
    case "over":
      parts.push("Over");
      break;
    case "cancelled":
      // The run's own word for it, as its card and its settings say it.
      parts.push(COURSE_RUN_STATUS_LABEL.cancelled);
      break;
  }
  return parts.filter((part): part is string => typeof part === "string" && part !== "");
}

/**
 * THE HEAD'S LINE FOR A REVIEWER, who opens the applications alone: where
 * the applications stand, from the intake's switch and dates, and nothing the
 * run's records say. Nor anything of applications they may not read: while
 * applications roll in it says the day early decisions are due by whether or
 * not anybody applied by the deadline, which a reviewer given a batch has no
 * way to know (the staff head leaves the day out when nobody did).
 */
export function reviewerHeadLineOf(facts: Pick<StandsFacts, "status" | "applyBy" | "resultsBy">, places: number | null, now: Date): string[] {
  const parts: (string | null)[] = [];
  const { stand, words } = applicationsStandOf(facts);
  switch (stand) {
    case "not-open":
    case "closed":
      parts.push(words);
      break;
    case "open":
      parts.push(words, facts.applyBy ? `Apply by ${dayOf(facts.applyBy)}` : null);
      break;
    case "rolling":
      parts.push(
        words,
        facts.resultsBy && isValidDateKey(facts.resultsBy) && londonDateKey(now) <= facts.resultsBy ? `Early decisions by ${day(facts.resultsBy)}` : null,
      );
      break;
  }
  parts.push(placesWords(places));
  return parts.filter((part): part is string => typeof part === "string" && part !== "");
}

// ---------------------------------------------------------------------------
// The sentence under the line
// ---------------------------------------------------------------------------

const NUMBER_WORDS = ["none", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];

/** "five", or "14" past twelve. */
export function numberWords(n: number): string {
  return n >= 0 && n < NUMBER_WORDS.length ? NUMBER_WORDS[n] : String(n);
}

const capital = (text: string) => (text ? text[0].toUpperCase() + text.slice(1) : text);

/** The counts the sentence says, read only by the home. Each is left out when it was not read. */
export type SentenceFacts = {
  /** While it is set up: its steps done, of all of them, and how many are left to do. */
  setUp?: { done: number; of: number; left: number } | null;
  /** Applications sent, and started and not sent, while applications are open. */
  applications?: { sent: number; started: number } | null;
  /** At the rolling stage: sent by the deadline, and since. */
  rounds?: { early: number; later: number } | null;
  /** Once applications are closed with nothing sent: how many applications are still waiting for a decision. */
  undecided?: number | null;
  /** While groups are made: coming, and of them in a group. */
  placing?: { coming: number; placed: number } | null;
  /** In a week under way: how many groups this week has met, of how many, and the next to meet today or tomorrow. */
  thisWeek?: { met: number; of: number; next: { group: string; at: Date } | null } | null;
};

/** How far setting up has come, in the sentence under the line: "5 of 9 steps are done and 3 are left to do." */
export function stepsLeftWords(done: number, of: number, left: number): string {
  const rest = left === 0 ? "none are" : left === 1 ? "1 is" : `${left} are`;
  return `${done} of ${of} steps are done and ${rest} left to do.`;
}

/** One sentence under the line: what is happening, in bold, then what is next. */
export type LineSentence = { lead: string; rest: string };

/** "{day}, {time}": a day and its London clock. */
const dayAndClock = (at: Date) => `${londonDayLabel(at)}, ${londonClockLabel(at)}`;

/** From 5pm in London a session is "tonight", as the register's own tags say it. */
const EVENING_FROM_HOUR = 17;
const evening = (at: Date) => Number(londonWallClockOf(at).hhmm.slice(0, 2)) >= EVENING_FROM_HOUR;

/**
 * THE SENTENCE UNDER THE LINE. Only what the records say: a count that was
 * not read, a day that is not stored, is left out of it rather than guessed.
 */
export function lineSentenceOf(given: StandsFacts, now: Date, said: SentenceFacts = {}): LineSentence {
  const facts = dated(given);
  const stage = stageOf(facts, now);
  const firstWeek = weekOneDay(facts);
  switch (stage) {
    case "setting-up": {
      // How far setting up has come, when the checklist was read, then when applications open.
      const steps = said.setUp ? stepsLeftWords(said.setUp.done, said.setUp.of, said.setUp.left) : null;
      const opening =
        facts.joinMode === "invitation"
          ? "Nobody has been invited yet."
          : facts.opensAt
            ? `Applications open on ${dayOf(facts.opensAt)}.`
            : "No day is set for applications to open yet.";
      return { lead: "Setting up.", rest: steps ? `${steps} ${opening}` : opening };
    }
    case "applying": {
      const rest: string[] = [];
      const apps = said.applications;
      if (apps) {
        const sent = apps.sent === 1 ? "1 has been sent so far" : `${apps.sent} have been sent so far`;
        rest.push(apps.started > 0 ? `${sent}, and ${apps.started} more ${apps.started === 1 ? "person has" : "people have"} started.` : `${sent}.`);
      }
      if (facts.applyBy) rest.push(`The early deadline is ${dayAndClock(facts.applyBy)}.`);
      return { lead: "Applications are open.", rest: rest.join(" ") };
    }
    case "rolling": {
      const rounds = said.rounds;
      const rest: string[] = [];
      // Nobody applied by the deadline: there is no early round to decide, so no day to decide it by.
      if (rounds && rounds.early === 0) {
        if (rounds.later > 0) {
          rest.push(
            `${rounds.later} ${rounds.later === 1 ? "application has" : "applications have"} come since the deadline, and ${rounds.later === 1 ? "is" : "are"} read as places allow.`,
          );
        }
        return { lead: "Nobody applied in the early round.", rest: rest.join(" ") };
      }
      if (isSet(facts.resultsBy)) rest.push(`Decide them by ${day(facts.resultsBy)}.`);
      if (rounds && rounds.later > 0) {
        rest.push(`${rounds.later} more ${rounds.later === 1 ? "has" : "have"} come since the deadline, and ${rounds.later === 1 ? "is" : "are"} read as places allow.`);
      }
      const lead = rounds
        ? `The early round is ${rounds.early} ${rounds.early === 1 ? "application" : "applications"}.`
        : "Past the early deadline, and applications are still open.";
      return { lead, rest: rest.join(" ") };
    }
    case "closed": {
      // Closed says nothing of the applications already in, until it is told how many still wait for a decision.
      const waiting = said.undecided ?? 0;
      return {
        lead: "Applications are closed.",
        rest: waiting > 0 ? `${waiting === 1 ? "1 application is" : `${waiting} applications are`} still waiting for a decision.` : "",
      };
    }
    case "placing": {
      const placing = said.placing;
      const goesOut = facts.run?.groupsGoOutOn ?? null;
      const next = isSet(goesOut) ? `Groups go out on ${day(goesOut)}.` : "";
      if (!placing) return { lead: "Placing people in groups.", rest: next };
      const waiting = placing.coming - placing.placed;
      const lead = placing.coming === 1 ? "1 person is coming." : `${placing.coming} people are coming.`;
      const where =
        placing.coming === 0
          ? ""
          : waiting === 0
            ? placing.coming === 1
              ? "They are in a group."
              : "All of them are in a group."
            : `${placing.placed} ${placing.placed === 1 ? "is" : "are"} in a group and ${waiting} ${waiting === 1 ? "isn’t" : "aren’t"} yet.`;
      return { lead, rest: [where, next].filter(Boolean).join(" ") };
    }
    case "groups-out":
      return { lead: "Groups have gone out.", rest: firstWeek ? `Week 1 starts on ${day(firstWeek)}.` : "" };
    case "weeks": {
      const week = weekOf(facts, now);
      if (!week || week.weekNumber === null) {
        return { lead: `${capital(week?.breakLabel?.trim() || "a week off")} this week.`, rest: nextWeekWords(facts, now) };
      }
      const rest: string[] = [];
      const thisWeek = said.thisWeek;
      if (thisWeek && thisWeek.of > 0) {
        const met =
          thisWeek.met === 0
            ? `No group has met yet`
            : thisWeek.met === thisWeek.of
              ? thisWeek.of === 1
                ? "The group has met"
                : `All ${numberWords(thisWeek.of)} groups have met`
              : `${capital(numberWords(thisWeek.met))} of ${numberWords(thisWeek.of)} groups ${thisWeek.met === 1 ? "has" : "have"} met`;
        const next = thisWeek.next;
        const when = next
          ? londonDateKey(next.at) === londonDateKey(now)
            ? `${evening(next.at) ? "tonight" : "today"} at ${londonClockLabel(next.at)}`
            : `tomorrow at ${londonClockLabel(next.at)}`
          : null;
        rest.push(next && when ? `${met}, and ${next.group} meets ${when}.` : `${met}.`);
      }
      const after = nextWeekWords(facts, now);
      if (after) rest.push(after);
      return { lead: `Week ${week.weekNumber} is under way.`, rest: rest.join(" ") };
    }
    case "finished": {
      const last = facts.run?.end.lastDateKey ?? null;
      return { lead: last ? `The course finished on ${day(last)}.` : "The course has finished.", rest: "Certificates come next." };
    }
    case "over":
      return { lead: "The course is over.", rest: "" };
    case "cancelled":
      return { lead: `${COURSE_RUN_STATUS_LABEL.cancelled}.`, rest: "" };
  }
}

/** "Week {n} opens on {day}.": the next taught week of the plan, by its own day. "" when there is none. */
function nextWeekWords(facts: StandsFacts, now: Date): string {
  const run = dated(facts).run;
  if (!run || !isValidDateKey(run.startDate)) return "";
  const next = nextWeekOf(facts, now);
  if (next) return `Week ${next.weekNumber} opens on ${day(next.opensOn)}.`;
  const today = londonDateKey(now);
  const last = run.end.lastDateKey;
  return last && last >= today ? `The last session is on ${day(last)}.` : "";
}
