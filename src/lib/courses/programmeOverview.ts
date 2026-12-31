import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { freedPlaceWindow, lastDayLabel } from "@/lib/applications/freedPlaces/rules";
import { leaverSaidWords } from "@/lib/applications/people/words";
import { slipsWaitingLink, slipsWaitingWords } from "@/lib/courses/drawCard/overviewLine";
import { readSlipsWaiting } from "@/lib/courses/drawCard/overviewReads";
import { namesInWords } from "@/lib/courses/facilitatingEmail";
import { resolveWeekDoc, resolveWeekDocsAt } from "@/lib/courses/groupResolve";
import { londonClockLabel, londonDayAndClock, londonDayLabel } from "@/lib/courses/londonLabels";
import {
  buildRunAttendance,
  dayLabel,
  groupSessions,
  groupsInWords,
  hasLeft,
  listGroups,
  programmeWeekNow,
  runThisWeek,
  weeksOf,
  type GroupSessionFacts,
  type ListedGroup,
  type RunAttendance,
  type RunRecords,
} from "@/lib/courses/programmeAttendance";
import { firstNameOfUser, readRunLeads, type RunLead } from "@/lib/courses/programmeLead";
import { leadsAndAdminsWords, leadsSaidTo } from "@/lib/courses/leadNames";
import {
  NO_GROUPS_YET,
  NO_WEEKS_YET,
  attendanceByWeek,
  chosenWeekOf,
  groupsInWeek,
  type GroupWorkCount,
  type OverviewByWeek,
} from "@/lib/courses/overviewByWeek";
import { countBuckets, doneCount } from "@/lib/courses/groupWeekWork/model";
import { groupWeekWorkView, readGroupsWeek } from "@/lib/courses/groupWeekWork/load";
import { emailsCountLine, readReminderState, remindLabel, type ReminderState } from "@/lib/courses/registerRemind";
import { followUpDueAt } from "@/lib/courses/unmarkedRegisters";
import { addDaysToKey, isValidDateKey, londonDateKey } from "@/lib/courses/weekPlan";
import { OPEN_WEEK_ONE, WEEK_ONE_NOT_READY, weekOneLine } from "@/lib/courses/weekOneLine";
import { weekIsReady } from "@/lib/courses/weekReady";
import { courseNudgeSessionWhere } from "@/lib/email/courseNudgeEmail";
import { readCoursesConfig, type CoursesConfig } from "@/lib/firestore/config";
import { leaverReasonFor, ownGroupForWeek, visitInWeek, type CourseEnrolmentDoc } from "@/lib/firestore/courseEnrolments";
import { normalizeCourseAttendance, type CourseAttendanceDoc } from "@/lib/firestore/courseAttendance";
import { campusForWeek, sessionModeForWeek, type CourseGroupDoc } from "@/lib/firestore/courseGroups";
import { weekDocId, type CourseRunDoc } from "@/lib/firestore/courses";
import { accountNamesOf, nameForViewer } from "@/lib/names/staffName";

/**
 * A PROGRAMME'S OVERVIEW, for its lead and admins: the
 * week the run is in, each group's session this week and its register, what
 * needs attention, who came by week, and how many are taking part. Every
 * value from a record, worded here on the server so the page only draws it.
 *
 * WHAT "NEEDS ATTENTION" CAN SAY, and each item goes away with the record
 * that put it there:
 *  - somebody marked absent at `ABSENT_IN_A_ROW` sessions in a row with no
 *    excuse (it goes when a later session marks them anything else, and
 *    once the run's last session is over: there is nothing left to miss);
 *  - a week not published that a group has reached, its previous session
 *    over (a group opens a week on Published, so that is what this asks; it
 *    goes when the week is published);
 *  - before any group has met, week 1 not READY (`weekIsReady`, the one
 *    answer): week 1 opens to everybody holding a place once it is marked
 *    ready, so the line carries the lead's "Mark ready" when the week
 *    is published (it goes when the week is marked ready, and the week card
 *    then says it is ready, with "Not ready" to take it back);
 *  - a register not finished once its session has ended, with the
 *    reminder's and the task's real times from the settings their jobs read
 *    (it goes when the register is finished, or marked as not held);
 *  - a group's slips not all copied in once the session that hands them out
 *    has ended (`./drawCard/overviewLine.ts`: the week, the session and the
 *    people are the group page's card's, and who waits is the Waiting
 *    piece's), with the way to the group's pathways and cases page on that
 *    week (it goes when everybody has theirs, or when that week's session
 *    starts). After the registers' lines, as it too follows a session that
 *    has ended, and before the leavers, which say what has happened;
 *  - somebody who left, whether or not a register marked them, with what
 *    they said when they gave a reason (it goes if they are put back); the
 *    reason of somebody who enrolled themselves is an admin's alone, as
 *    their leave page told them (`leaverReasonFor`).
 *
 * NOT BUILT, and so not drawn: the design's "Email Freya" (a lead writing to
 * one person through the site is new, and its email is not designed), the
 * week's readiness detail ("2 of 3 readings and the guide are missing": a
 * week has no Ready checklist yet), "Kofi can't make it" (Can't make it is
 * said on the group's register, which each session card's See it opens, and
 * is not repeated here) and the Updates card (the Updates job).
 */

export type OverviewRailWeek = {
  weekNumber: number;
  /** "Week 3". */
  label: string;
  /** "Thu 12 Nov": the day the run's week starts. */
  date: string;
  state: "done" | "current" | "to-come";
  /** "done", "this week", "to come": what the rail's colour says, in words. */
  stateWord: string;
};

export type OverviewWeek = {
  /** "This week", "Before the start", "Finished". */
  label: string;
  /** "Week 3 of 6", or a break's own name. */
  title: string;
  /** "Thu 12 to Wed 18 Nov". */
  span: string;
  /** The week's own title, as written on it, or null. */
  theme: string | null;
  /** "Open week 3", for an admin, to the week's editor; null for anybody else. */
  open: { href: string; label: string } | null;
  /**
   * Week 1, before any group has met, once it is marked ready: what the card
   * says of it, and "Not ready" to take it back. Null otherwise (a week 1 not
   * ready is a line under Needs attention, with "Mark ready").
   */
  ready: OverviewReady | null;
  rail: OverviewRailWeek[];
};

/** A week's Ready, for the one control that stores it (`MarkReady`). */
export type OverviewReady = {
  runId: string;
  weekId: string;
  /** Whether it is ready now (`weekIsReady`). */
  ready: boolean;
  /** What the page says beside the control. */
  line: string;
};

export type OverviewSession = {
  groupId: string;
  groupName: string;
  /** "Thu 12 Nov · 6pm", "Today · 6pm", "Tomorrow · 1pm". */
  when: string;
  /** The session's day in London ("2026-11-12"), which orders the week's list. */
  dateKey: string;
  today: boolean;
  /** The room, "Online", or "" when there is nothing to print. */
  where: string;
  facilitators: { uid: string; name: string }[];
  state: "finished" | "not-finished" | "today" | "tomorrow" | "later" | "not-held";
  /** "Register finished", "Register not finished", "Today, 6pm", "Tomorrow", "Wed 18 Nov", "Not held". */
  pill: string;
  /** "7 of 8 came", "Saved, not finished. 6 of 8 so far.", "7 in the group", or null. */
  line: string | null;
  /** The group's row on the Attendance tab, for a finished register. */
  seeIt: string | null;
  /** The press that emails the group's facilitators now, when there is anybody to email. */
  remind: {
    sessionKey: string;
    label: string;
    count: number;
    countLine: string;
    confirm: string;
  } | null;
  /** "Grace was reminded on Wed 18 Nov at 8am.", or null. */
  reminded: string | null;
};

export type OverviewAttention = {
  kind: "absent" | "week" | "register" | "slips" | "left";
  title: string;
  detail: string;
  link: { href: string; label: string } | null;
  /** Week 1 not ready before any group has met: "Mark ready", when it has something in it. */
  ready?: OverviewReady | null;
};

export type OverviewModel = {
  /** Null while the run has no start date or no taught weeks. */
  week: OverviewWeek | null;
  sessions: OverviewSession[];
  attention: OverviewAttention[];
  /** Attendance by week across the programme, and one row per group for the chosen week (`./overviewByWeek.ts`). */
  byWeek: OverviewByWeek;
  people: { takingPart: number; left: number; line: string };
  /** The register's own word for finishing it: "finished" or "pushed". */
  ending: "finished" | "pushed";
};

/**
 * Who the Overview is drawn for: whether they are an admin (who is a row),
 * who they are (their own task's words), and their role, which decides the
 * name each person is shown by (`nameForViewer`: the committee and admins
 * see the full name, a lead who is not on the committee the name people go
 * by). Left out, every name is the name people go by.
 */
export type OverviewViewer = { isAdmin: boolean; uid: string; role?: string | null };

/** Where the programme's own tabs are, and the run, for the links. */
export type OverviewPlace = {
  /** "/admin/admissions/forms/<round>/programmes/<programme>", no trailing slash. */
  programmePath: string;
  courseId: string;
  /** When decision day's emails went, for the freed places line. */
  decisionsSentAt: Date | null;
  /** The programme is an incubator's: its groups' pages count no week's work, so neither does the Overview. */
  incubator?: boolean;
};

const DAY_PARTS = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  weekday: "short",
  day: "numeric",
  month: "short",
});

function parts(dateKey: string): { weekday: string; day: string; month: string } {
  const found = DAY_PARTS.formatToParts(new Date(`${dateKey}T12:00:00Z`));
  const get = (type: string) => found.find((part) => part.type === type)?.value ?? "";
  return { weekday: get("weekday"), day: get("day"), month: get("month") };
}

/** "Thu 12 to Wed 18 Nov", or "Thu 26 Nov to Wed 2 Dec" across a month's end. */
export function weekSpanLabel(startKey: string): string {
  if (!isValidDateKey(startKey)) return "";
  const endKey = addDaysToKey(startKey, 6);
  const start = parts(startKey);
  const end = parts(endKey);
  return start.month === end.month
    ? `${start.weekday} ${start.day} to ${end.weekday} ${end.day} ${end.month}`
    : `${start.weekday} ${start.day} ${start.month} to ${end.weekday} ${end.day} ${end.month}`;
}

/** The run's taught weeks, each with the day its slot starts. */
export function taughtSlots(records: RunRecords): { weekNumber: number; index: number; startKey: string }[] {
  const { startDate, weekPlan } = records.run;
  if (!isValidDateKey(startDate)) return [];
  const out: { weekNumber: number; index: number; startKey: string }[] = [];
  weekPlan.forEach((entry, index) => {
    if (entry.kind !== "week") return;
    out.push({ weekNumber: entry.weekNumber, index, startKey: addDaysToKey(startDate, index * 7) });
  });
  return out;
}

/** The week the card is about, and the days it spans: the current slot, week 1 before the start, the last after the end. */
function cardWeek(
  records: RunRecords,
  now: Date,
): { phase: "before" | "running" | "after"; index: number; startKey: string; weekNumber: number | null; breakLabel: string | null } | null {
  const slots = taughtSlots(records);
  const current = slots.length > 0 ? programmeWeekNow(records.run, now) : null;
  if (!current) return null;
  if (current.phase === "before") {
    return { phase: "before", index: slots[0].index, startKey: slots[0].startKey, weekNumber: slots[0].weekNumber, breakLabel: null };
  }
  if (current.phase === "after") {
    const last = slots[slots.length - 1];
    return { phase: "after", index: last.index, startKey: last.startKey, weekNumber: last.weekNumber, breakLabel: null };
  }
  return {
    phase: "running",
    index: current.planIndex ?? 0,
    startKey: current.slotStartKey,
    weekNumber: current.weekNumber,
    breakLabel: current.breakLabel,
  };
}

function weekCard(
  records: RunRecords,
  card: NonNullable<ReturnType<typeof cardWeek>>,
  theme: string | null,
  programmePath: string,
): OverviewWeek {
  const slots = taughtSlots(records);
  const total = slots.length;
  const label = card.phase === "before" ? "Before the start" : card.phase === "after" ? "Finished" : "This week";
  const title =
    card.weekNumber !== null ? `Week ${card.weekNumber} of ${total}` : (card.breakLabel?.trim() || "A week off");
  // The week's page on the programme's own Weeks tab, which the lead and
  // admins both reach.
  const open =
    card.weekNumber !== null
      ? {
          href: `${programmePath}/weeks/${weekDocId(card.weekNumber)}`,
          label: `Open week ${card.weekNumber}`,
        }
      : null;
  const rail = slots.map((slot): OverviewRailWeek => {
    const state: OverviewRailWeek["state"] =
      card.phase === "before"
        ? "to-come"
        : card.phase === "after"
          ? "done"
          : slot.index < card.index
            ? "done"
            : slot.index === card.index
              ? "current"
              : "to-come";
    return {
      weekNumber: slot.weekNumber,
      label: `Week ${slot.weekNumber}`,
      date: dayLabel(slot.startKey),
      state,
      stateWord: state === "done" ? "done" : state === "current" ? "this week" : "to come",
    };
  });
  return {
    label,
    title,
    span: weekSpanLabel(card.startKey),
    theme: card.weekNumber !== null ? theme : null,
    open,
    ready: null,
    rail,
  };
}

/** What the week card says of week 1 once it is marked ready, before any group has met. */
const WEEK_ONE_READY = "Ready: everyone holding a place can open week 1.";

/**
 * The people on a group's register for one week: everybody listed whose cell
 * is not before or after them. Somebody on a ONE-WEEK VISIT is on the host's
 * register that week, never their own group's: their row is listed under
 * their own group, and its cell for the visit's week is read off the host's
 * register (`listGroups`), so it is counted on the host's row and nowhere
 * else. Everybody else is counted under the group they are listed in, as
 * always.
 */
export function onRegister(
  listed: ListedGroup,
  weekNumber: number,
  everyone: readonly ListedGroup[],
): { came: number; marked: number; of: number } {
  let came = 0;
  let marked = 0;
  let of = 0;
  const people = everyone.flatMap((each) =>
    each.people.filter(({ enrolment }) => {
      const visit = visitInWeek(enrolment, weekNumber);
      return visit ? visit.groupId === listed.group.id : each.group.id === listed.group.id;
    }),
  );
  for (const { row } of people) {
    const cell = row.cells.find((c) => c.weekNumber === weekNumber);
    if (!cell || cell.state === "before" || cell.state === "after" || cell.state === "none") continue;
    of += 1;
    if (cell.state === "mark" && cell.mark) {
      marked += 1;
      if (cell.mark === "present" || cell.mark === "late" || cell.mark === "left-early") came += 1;
    }
  }
  return { came, marked, of };
}

/**
 * "you and admins", "Claudia and admins", "admins": who gets the unfinished register's task, which every lead who
 * stands is given ("you, Tess and admins" to a co-lead, "Claudia, Tess and admins" to an admin).
 */
function taskPeople(leads: readonly RunLead[], viewer: OverviewViewer): string {
  return leadsAndAdminsWords(leadsSaidTo(leads, viewer.uid));
}

const capitalise = (text: string) => (text ? text[0].toUpperCase() + text.slice(1) : text);

/** "Grace was reminded on Wed 18 Nov at 8am.", for the latest reminder. */
function remindedLine(state: ReminderState): string | null {
  if (state.reminded.length === 0) return null;
  const names = namesInWords(state.reminded.map((person) => person.firstName || "Their facilitator"));
  const latest = state.reminded.reduce((a, b) => (a.at.getTime() >= b.at.getTime() ? a : b));
  return `${names} ${state.reminded.length === 1 ? "was" : "were"} reminded on ${londonDayAndClock(latest.at)}.`;
}

/**
 * WHETHER ANY GROUP OF THE RUN HAS MET: a session of one of its groups that
 * still meet has started. Until then the Overview is "Get ready for week 1",
 * and week 1's readiness is said; from then on it is
 * the week the run is in. The one answer for both.
 */
export function anyGroupHasMet(records: RunRecords, now: Date): boolean {
  return records.groups.some((group) => [...groupSessions(records, group, now).values()].some((facts) => facts.started));
}

/** Somebody who left the run, as the Overview names them. */
type RunLeaver = {
  enrolment: CourseEnrolmentDoc;
  /** Their whole name, as the grid names people. */
  name: string;
  /** The civil date they left, or null when it is not on record. */
  leftDateKey: string | null;
  /** The group whose register they are off, or null for none. */
  entry: ListedGroup | null;
};

/**
 * WHO HAS LEFT THE RUN, for the Overview's "left" cards and its people line:
 * every learner enrolment of the run that left (withdrawn by its owner or
 * removed by staff, `hasLeft`, the test People asks of each seat), whether
 * or not a register marked them. So somebody who leaves before their group
 * first meets is named, with the day and what they said, on the one page of
 * a combined form's programme that reads a leaver's reason (an intake's
 * person page reads it in the same words, `leaverSaidWords`).
 *
 * Somebody a register marked comes first, as the grid lists them (its
 * groups in order, names within), in the group whose register last marked
 * them, of the groups that were theirs (never a one-week visit's host,
 * `listGroups`); then everybody no register marked, by name, in the group their seat
 * names (none once staff took them off, which clears it). Then the most
 * recent first. The grid, its CSV and the facilitators' register keep their
 * own rule (`isListed`): a row there is somebody a register marked.
 */
function leaversOfRun(records: RunRecords, listed: readonly ListedGroup[], viewer: OverviewViewer): RunLeaver[] {
  const out: RunLeaver[] = [];
  const named = new Set<string>();
  for (const entry of listed) {
    for (const { enrolment, row } of entry.people) {
      if (!hasLeft(enrolment) || named.has(enrolment.uid)) continue;
      named.add(enrolment.uid);
      out.push({ enrolment, name: row.name, leftDateKey: row.leftDateKey, entry });
    }
  }
  const unmarked: RunLeaver[] = [];
  for (const enrolment of records.enrolments) {
    if (!hasLeft(enrolment) || named.has(enrolment.uid)) continue;
    named.add(enrolment.uid);
    // The group their place names: the one they were in when they left. No
    // register marked them, so no week of theirs is read.
    unmarked.push({
      enrolment,
      name: nameForViewer(viewer, accountNamesOf(records.accounts.get(enrolment.uid) ?? {}), "NAISI member"),
      leftDateKey: enrolment.droppedOutAt ? londonDateKey(enrolment.droppedOutAt) : null,
      entry: enrolment.groupId ? (listed.find((each) => each.group.id === enrolment.groupId) ?? null) : null,
    });
  }
  unmarked.sort((a, b) => a.name.localeCompare(b.name, "en-GB") || a.enrolment.uid.localeCompare(b.enrolment.uid));
  out.push(...unmarked);
  return out.sort((a, b) => (b.leftDateKey ?? "").localeCompare(a.leftDateKey ?? ""));
}

// ---------------------------------------------------------------------------
// Two of Needs attention's lines, shared with the Programmes page
// ---------------------------------------------------------------------------

/** "Week 3 isn’t ready, and Group C has reached it": a week not published that a group has reached. */
export function weekReachedTitle(weekNumber: number, names: readonly string[]): string {
  return `Week ${weekNumber} isn’t ready, and ${groupsInWords(names)} ${names.length === 1 ? "has" : "have"} reached it`;
}

/** "Group B’s register for Tue 10 Nov isn’t finished": a register not finished once its session has ended. */
export function registerNotDoneTitle(groupName: string, dateKey: string, ending: "finished" | "pushed"): string {
  return `${groupName}’s register for ${dayLabel(dateKey)} isn’t ${ending}`;
}

export type ReachedWeek = { names: string[]; lastKey: string; nextKey: string };

/**
 * The weeks a group has reached that are not published, lowest first: the
 * group's previous session is over and its next is still to come, and the
 * week that next session teaches is not published for the group. Asks only
 * the clock of each group's sessions, never a register. Reads those weeks,
 * for such groups alone, in one batch (`resolveWeekDocsAt`: the group's copy,
 * else the run's), then takes the groups in the order they were handed.
 */
export async function reachedWeeksOf(
  db: Firestore,
  runId: string,
  entries: readonly { group: { id: string; name: string }; sessions: Map<number, GroupSessionFacts> }[],
): Promise<[number, ReachedWeek][]> {
  const candidates: { name: string; groupId: string; previous: GroupSessionFacts; next: GroupSessionFacts }[] = [];
  for (const entry of entries) {
    const ordered = [...entry.sessions.values()]
      .filter((facts) => facts.startsAt !== null)
      .sort((a, b) => (a.startsAt as Date).getTime() - (b.startsAt as Date).getTime());
    const nextAt = ordered.findIndex((facts) => !facts.started);
    if (nextAt <= 0) continue;
    const previous = ordered[nextAt - 1];
    const next = ordered[nextAt];
    if (!previous.ended) continue;
    candidates.push({ name: entry.group.name, groupId: entry.group.id, previous, next });
  }
  const weeks = await resolveWeekDocsAt(
    db,
    runId,
    candidates.map((each) => ({ groupId: each.groupId, weekId: each.next.session.weekId })),
  );
  const reached = new Map<number, ReachedWeek>();
  candidates.forEach(({ name, previous, next }, at) => {
    if (weeks[at].week?.published) return;
    const found = reached.get(next.session.weekNumber) ?? { names: [], lastKey: "", nextKey: "" };
    found.names.push(name);
    if (!found.lastKey || previous.session.dateKey < found.lastKey) found.lastKey = previous.session.dateKey;
    if (!found.nextKey || next.session.dateKey < found.nextKey) found.nextKey = next.session.dateKey;
    reached.set(next.session.weekNumber, found);
  });
  return [...reached].sort((a, b) => a[0] - b[0]);
}

/**
 * THE FIRST THING THAT NEEDS THE LEAD, as the Programmes page's card says it:
 * one line, or null. Only two of Needs attention's kinds, in the Overview's
 * own words and its own order: a week not ready that a group has reached,
 * then a register not finished once its session has ended. Neither names a
 * member, and neither needs anybody's place read, which is what keeps this
 * cheap enough to ask of every programme on one page; the Overview's other
 * lines (absences, week 1 before the start, slips, leavers) are left to the
 * Overview, so the card's line is not always the Overview's first.
 *
 * `groups` are the run's live groups in the order every tab lists them
 * (`readRunEnd`'s). Reads nothing before any group has met. Then the weeks
 * groups have reached, in one batch, which asks only the clock; and only
 * when no such week is found, the run's registers (one equality on one
 * field, so no declared index) and, through `ending`, the register's own
 * word for finishing.
 */
export async function firstNeedsYou(
  db: Firestore,
  run: CourseRunDoc,
  groups: readonly CourseGroupDoc[],
  ending: () => Promise<"finished" | "pushed">,
  now: Date,
): Promise<string | null> {
  const named = groups.map((group) => ({ ...group, name: group.name.trim() || "Untitled group" }));
  const clockOnly = { run, registers: new Map<string, CourseAttendanceDoc>() };
  const byClock = named.map((group) => ({ group, sessions: groupSessions(clockOnly, group, now) }));
  if (!byClock.some(({ sessions }) => [...sessions.values()].some((facts) => facts.started))) return null;

  const [first] = await reachedWeeksOf(db, run.id, byClock);
  if (first) return weekReachedTitle(first[0], first[1].names);

  const [snap, word] = await Promise.all([
    db.collection("courseAttendance").where("runId", "==", run.id).get(),
    ending(),
  ]);
  const registers = new Map<string, CourseAttendanceDoc>();
  for (const doc of snap.docs) {
    const register = normalizeCourseAttendance(doc.id, doc.data() ?? {});
    if (register.runId === run.id) registers.set(doc.id, register);
  }
  const entries = named.map((group) => ({ group, sessions: groupSessions({ run, registers }, group, now) }));
  for (const { group, sessions } of entries) {
    const unfinished = [...sessions.values()]
      .filter((facts) => facts.tag === "not-finished")
      .sort((a, b) => a.session.weekNumber - b.session.weekNumber)[0];
    if (unfinished) return registerNotDoneTitle(group.name, unfinished.session.dateKey, word);
  }
  return null;
}

/**
 * THE OVERVIEW. Reads the week docs it needs, the reminder markers of the
 * registers not finished, the settings the chase reads and, for a group past
 * the session that hands a week's slips out, that course's weeks and draw
 * (`readSlipsWaiting`); everything else comes from the records the
 * Attendance tab reads.
 */
export async function buildProgrammeOverview(
  db: Firestore,
  records: RunRecords,
  viewer: OverviewViewer,
  place: OverviewPlace,
  now: Date,
  /** The week the groups are shown for (`?week=`), or null for the week the page opens on. */
  chosenWeek: number | null = null,
): Promise<OverviewModel> {
  // The lead's and admins' tab: staff of the intake, named everybody placed (`placementIsNamedTo`).
  const attendance: RunAttendance = buildRunAttendance(records, { ...viewer, staff: true }, now);
  const listed = listGroups(records, { ...viewer, staff: true }, now, weeksOf(records));
  const ending = attendance.ending;
  // The slips not copied in read beside the settings and the lead: nothing for a group not past a hand-out session.
  const [config, leads, slips] = await Promise.all([
    readCoursesConfig(db),
    readRunLeads(db, records.run.id),
    readSlipsWaiting(db, { records, viewer, now }),
  ]);
  const todayKey = londonDateKey(now);
  const tomorrowKey = addDaysToKey(todayKey, 1);
  const attendanceHref = (groupId?: string) =>
    `${place.programmePath}/attendance${groupId ? `?group=${encodeURIComponent(groupId)}` : ""}`;

  // ── Week 1 before any group has met ──────────────────────────────
  // Week 1 opens to everybody holding a place once it is marked ready, so
  // until a group has met the page says whether it is, through the one answer.
  const anyGroupMet = anyGroupHasMet(records, now);
  const planHasWeekOne = records.run.weekPlan.some((entry) => entry.kind === "week" && entry.weekNumber === 1);
  const weekOneId = weekDocId(1);
  const weekOne =
    !anyGroupMet && planHasWeekOne ? (await resolveWeekDoc(db, records.run.id, null, weekOneId)).week : null;
  const weekOneReady = weekIsReady(weekOne);

  // ── The week ─────────────────────────────────────────────────────────────
  const card = cardWeek(records, now);
  let week: OverviewWeek | null = null;
  if (card) {
    const theme =
      card.weekNumber !== null
        ? ((await resolveWeekDoc(db, records.run.id, null, weekDocId(card.weekNumber))).week?.title.trim() || null)
        : null;
    week = weekCard(records, card, theme, place.programmePath);
    if (!anyGroupMet && card.weekNumber === 1 && weekOneReady) {
      week.ready = { runId: records.run.id, weekId: weekOneId, ready: true, line: WEEK_ONE_READY };
    }
  }

  // ── Reminders: every register not finished, read once ───────────────────
  const reminderStates = new Map<string, ReminderState>();
  for (const entry of listed) {
    for (const facts of entry.sessions.values()) {
      if (facts.tag !== "not-finished") continue;
      reminderStates.set(
        `${entry.group.id}__${facts.session.sessionKey}`,
        await readReminderState(db, entry.group, facts.session.sessionKey, now, viewer.uid),
      );
    }
  }

  // ── Sessions this week ───────────────────────────────────────────────────
  const sessions: OverviewSession[] = [];
  if (card) {
    const endKey = addDaysToKey(card.startKey, 6);
    const inWeek: { entry: ListedGroup; facts: GroupSessionFacts }[] = [];
    for (const entry of listed) {
      for (const facts of entry.sessions.values()) {
        const key = facts.session.dateKey;
        if (key && key >= card.startKey && key <= endKey) inWeek.push({ entry, facts });
      }
    }
    // By when they start, as the Overview tab draws the week's sessions: this is a
    // list of what happens when, so it reads in time. Two sessions at the
    // same moment come in the order every tab lists its groups (`listed`,
    // `compareGroupsByMeeting`).
    const groupAt = new Map(listed.map((entry, index) => [entry.group.id, index]));
    inWeek.sort(
      (a, b) =>
        (a.facts.startsAt?.getTime() ?? Infinity) - (b.facts.startsAt?.getTime() ?? Infinity) ||
        (groupAt.get(a.entry.group.id) ?? 0) - (groupAt.get(b.entry.group.id) ?? 0),
    );
    for (const { entry, facts } of inWeek) {
      const { group } = entry;
      const isToday = facts.session.dateKey === todayKey;
      const isTomorrow = facts.session.dateKey === tomorrowKey;
      const clock = facts.startsAt ? londonClockLabel(facts.startsAt) : "";
      const day = isToday ? "Today" : isTomorrow ? "Tomorrow" : facts.startsAt ? londonDayLabel(facts.startsAt) : dayLabel(facts.session.dateKey);
      const counts = onRegister(entry, facts.session.weekNumber, listed);
      const base = {
        groupId: group.id,
        groupName: group.name,
        when: clock ? `${day} · ${clock}` : day,
        dateKey: facts.session.dateKey ?? "",
        today: isToday,
        where: courseNudgeSessionWhere(facts.session.session, sessionModeForWeek(group, facts.session.weekId), campusForWeek(group, facts.session.weekId)),
        facilitators: entry.facilitators.map((person) => ({ uid: person.uid, name: person.name })),
        seeIt: null,
        remind: null,
        reminded: null,
      };
      if (!facts.held) {
        sessions.push({ ...base, state: "not-held", pill: "Not held", line: null });
      } else if (facts.finished) {
        sessions.push({
          ...base,
          state: "finished",
          pill: `Register ${ending}`,
          line: `${counts.came} of ${counts.of} came`,
          seeIt: attendanceHref(group.id),
        });
      } else if (facts.ended && !facts.owed) {
        // It passed while the group was archived: nobody met, and nobody is
        // asked for its register (`registerOwed`).
        sessions.push({ ...base, state: "not-held", pill: "Not held", line: null });
      } else if (facts.ended) {
        const reminder = reminderStates.get(`${group.id}__${facts.session.sessionKey}`) ?? { sendable: [], reminded: [] };
        const count = reminder.sendable.length;
        const sessionDay = dayLabel(facts.session.dateKey);
        sessions.push({
          ...base,
          state: "not-finished",
          pill: `Register not ${ending}`,
          line:
            counts.marked > 0
              ? `Saved, not ${ending}. ${counts.came} of ${counts.of} so far.`
              : "Nothing’s saved yet.",
          remind:
            count > 0 && facts.startsAt
              ? {
                  sessionKey: facts.session.sessionKey,
                  label: remindLabel(reminder.sendable),
                  count,
                  countLine: emailsCountLine(count),
                  confirm:
                    `${remindLabel(reminder.sendable)} to ${ending === "finished" ? "finish" : "push"} ` +
                    `${group.name}’s register for ${sessionDay}? This emails ${count} ${count === 1 ? "person" : "people"}.`,
                }
              : null,
          reminded: remindedLine(reminder),
        });
      } else if (isToday) {
        sessions.push({
          ...base,
          state: "today",
          pill: clock ? `Today, ${clock}` : "Today",
          line: `${counts.of} in the group`,
        });
      } else if (isTomorrow) {
        sessions.push({ ...base, state: "tomorrow", pill: "Tomorrow", line: null });
      } else {
        sessions.push({ ...base, state: "later", pill: dayLabel(facts.session.dateKey), line: null });
      }
    }
  }

  // ── Needs attention ──────────────────────────────────────────────────────
  const attention: OverviewAttention[] = [];

  // Somebody absent at sessions in a row, with no excuse.
  for (const entry of listed) {
    for (const { row } of entry.people) {
      if (row.absentInARow === 0) continue;
      attention.push({
        kind: "absent",
        title: `${row.name} has missed ${row.absentInARow} sessions in a row without saying`,
        detail: `${entry.group.name} · weeks ${namesInWords(row.absentWeeks.map(String))}`,
        link: null,
      });
    }
  }

  // Week 1 not ready before any group has met: the lead's "Mark ready" once
  // it holds something, published or not, as marking it ready publishes it
  // (Zach, 26 October 2026); while it has no page or nothing in it, the way
  // to its page on the Weeks tab, where its Markdown is pasted. The words are
  // `weekOneLine`'s, which the checklist before the start and Publish's own
  // page say too.
  const weekOneSays = !anyGroupMet && planHasWeekOne ? weekOneLine(weekOne) : null;
  if (weekOneSays && !weekOneSays.ready) {
    attention.push({
      kind: "week",
      title: WEEK_ONE_NOT_READY,
      detail: weekOneSays.detail,
      link: weekOneSays.open ? { href: `${place.programmePath}/weeks/${weekOneId}`, label: OPEN_WEEK_ONE } : null,
      ready: weekOneSays.markReady ? { runId: records.run.id, weekId: weekOneId, ready: false, line: "" } : null,
    });
  }

  // A week not published that a group has reached: its previous session is
  // over and its next is still to come.
  const reached = await reachedWeeksOf(db, records.run.id, listed);
  for (const [weekNumber, found] of reached) {
    const who = groupsInWords(found.names);
    const one = found.names.length === 1;
    attention.push({
      kind: "week",
      title: weekReachedTitle(weekNumber, found.names),
      detail: one
        ? `${who} met on ${dayLabel(found.lastKey)} and meets again on ${dayLabel(found.nextKey)}. Week ${weekNumber} isn’t published, so people in the group can’t open it yet.`
        : `${who} meet again from ${dayLabel(found.nextKey)}. Week ${weekNumber} isn’t published, so people in these groups can’t open it yet.`,
      link: {
        href: `${place.programmePath}/weeks/${weekDocId(weekNumber)}`,
        label: `Open week ${weekNumber}`,
      },
    });
  }

  // A register not finished once its session has ended.
  for (const entry of listed) {
    const unfinished = [...entry.sessions.values()]
      .filter((facts) => facts.tag === "not-finished")
      .sort((a, b) => a.session.weekNumber - b.session.weekNumber);
    for (const facts of unfinished) {
      const state = reminderStates.get(`${entry.group.id}__${facts.session.sessionKey}`) ?? { sendable: [], reminded: [] };
      attention.push({
        kind: "register",
        title: registerNotDoneTitle(entry.group.name, facts.session.dateKey, ending),
        detail: chaseDetail(entry, facts, state, records, config, leads, viewer, now, ending),
        // The ways to take it in a facilitator's place, on the group's page,
        // open on that week (`?take=`): taking it, giving the session to
        // somebody else, or saying it didn't happen.
        link: {
          href: `${place.programmePath}/groups/${encodeURIComponent(entry.group.id)}?take=${facts.session.weekNumber}`,
          label: "Take the register",
        },
      });
    }
  }

  // A group's slips not all copied in after the session that hands them out, in the order every tab lists its groups.
  for (const entry of listed) {
    const waiting = slips.get(entry.group.id);
    if (!waiting) continue;
    attention.push({
      kind: "slips",
      title: slipsWaitingWords(entry.group.name, waiting),
      detail: "",
      link: slipsWaitingLink(entry.group.id, waiting),
    });
  }

  // Somebody who left, the most recent first.
  const leavers = leaversOfRun(records, listed, viewer);
  for (const { enrolment, name, leftDateKey, entry } of leavers) {
    const first = firstNameOfUser(records.accounts.get(enrolment.uid) ?? {}) || name;
    const sentences: string[] = [];
    // What they said, where this reader reads it (`leaverReasonFor`): never the lead's for a seat they enrolled on themselves.
    const said = leaverReasonFor(enrolment, viewer);
    if (said) sentences.push(leaverSaidWords(first, said));
    // The register they are off: the group of theirs a register last marked
    // them in, or the group their seat names. A removal clears the seat's group, so
    // somebody taken off before any register marked them is off none.
    if (entry && leftDateKey && enrolment.droppedOutAt) {
      const leftAt = enrolment.droppedOutAt.getTime();
      const firstWeekGone = [...entry.sessions.values()]
        .filter((facts) => facts.startsAt !== null && (facts.startsAt as Date).getTime() >= leftAt)
        .sort((a, b) => a.session.weekNumber - b.session.weekNumber)[0];
      if (firstWeekGone) {
        sentences.push(`${first}’s off ${entry.group.name}’s register from week ${firstWeekGone.session.weekNumber}.`);
      }
    } else if (entry) {
      sentences.push(`${first}’s off ${entry.group.name}’s register.`);
    }
    attention.push({
      kind: "left",
      title: leftDateKey ? `${name} left on ${dayLabel(leftDateKey)}` : `${name} left`,
      detail: sentences.join(" "),
      link: null,
    });
  }

  // ── Attendance by week, and the groups in the chosen week ─────────────
  const byWeek = await overviewByWeek(db, records, listed, attendance, viewer, place, chosenWeek, anyGroupMet, now);

  // ── People ───────────────────────────────────────────────────────────────
  // Taking part is the grid's own rule (`isListed`, which `listGroups`
  // asks); left is everybody the cards above name.
  let takingPart = 0;
  for (const entry of listed) {
    for (const { enrolment } of entry.people) {
      if (!hasLeft(enrolment)) takingPart += 1;
    }
  }
  const left = leavers.length;
  const window = freedPlaceWindow(place.decisionsSentAt, records.run, now);
  const placesLine =
    window.state === "open"
      ? `Freed places can be offered until ${lastDayLabel(window)}, the end of week 1.`
      : window.state === "closed"
        ? "Places can’t be offered after week 1."
        : null;
  const peopleLine = [left > 0 ? `${left} left.` : "Nobody has left.", placesLine].filter(Boolean).join(" ");

  return {
    week,
    sessions,
    attention,
    byWeek,
    people: { takingPart, left, line: peopleLine },
    ending,
  };
}

/**
 * What happens next to a register not finished, from the jobs' own switches
 * and the hours in Course settings, counted from the session's end as the
 * jobs count: "We’ll remind Grace on Wed 18 Nov at 8am. If it’s still not
 * finished on Thu 19 Nov at 8am, you and admins get a task." A part whose job
 * is switched off is left out, as the register's own page leaves it out.
 */
function chaseDetail(
  entry: ListedGroup,
  facts: GroupSessionFacts,
  state: ReminderState,
  records: RunRecords,
  config: CoursesConfig,
  leads: readonly RunLead[],
  viewer: OverviewViewer,
  now: Date,
  ending: "finished" | "pushed",
): string {
  const sentences: string[] = [];
  const endsAt = facts.endsAt;
  const reminded = remindedLine(state);
  if (reminded) {
    sentences.push(reminded);
  } else if (records.switches.remindersOn && endsAt && entry.facilitators.length > 0) {
    const at = followUpDueAt(endsAt, config.unmarkedRegisterGraceHours);
    if (at.getTime() > now.getTime()) {
      sentences.push(
        `We’ll remind ${namesInWords(entry.facilitators.map((person) => person.firstName))} on ${londonDayAndClock(at)}.`,
      );
    }
  }
  if (records.switches.tasksOn && endsAt) {
    const at = followUpDueAt(endsAt, config.registerTaskHours);
    const who = taskPeople(leads, viewer);
    sentences.push(
      at.getTime() > now.getTime()
        ? `If it’s still not ${ending} on ${londonDayAndClock(at)}, ${who} get a task.`
        : `${capitalise(who)} have a task for it.`,
    );
  }
  return sentences.join(" ");
}

/**
 * ATTENDANCE BY WEEK AND THE GROUPS IN THE CHOSEN WEEK
 * (`./overviewByWeek.ts`), from the Attendance tab's own rows (`listed`)
 * and each group's week as its own page counts it. The one read it adds is
 * the chosen week's work, for every group at once (`readGroupsWeek`), never
 * while "Get ready for week 1" takes the tab's place, and a
 * read of it that fails draws "Not tracked" rather than no page, as a
 * group's page draws no card.
 */
async function overviewByWeek(
  db: Firestore,
  records: RunRecords,
  listed: readonly ListedGroup[],
  attendance: RunAttendance,
  viewer: OverviewViewer,
  place: OverviewPlace,
  chosenWeek: number | null,
  anyGroupMet: boolean,
  now: Date,
): Promise<OverviewByWeek> {
  const { ending } = attendance;
  const weeks = weeksOf(records);
  if (weeks.length === 0) return { weeks: [], groups: null, blank: NO_WEEKS_YET };
  if (listed.length === 0) return { weeks: [], groups: null, blank: NO_GROUPS_YET };
  const todayKey = londonDateKey(now);
  const thisWeek = runThisWeek(records.run, now);
  const slots = taughtSlots(records);
  const rows = attendanceByWeek({ listed, weeks, slots, thisWeek, totals: attendance.totals, ending });
  const weekNumber = chosenWeekOf({ asked: chosenWeek, weeks, slots, thisWeek, todayKey });
  if (weekNumber === null) return { weeks: rows, groups: null, blank: null };
  // Nothing of the week's work is read while "Get ready for week 1" takes the tab's place (`anyGroupHasMet`).
  const work =
    place.incubator || !anyGroupMet ? new Map<string, GroupWorkCount>() : await readWorkCounts(db, records, weekNumber, viewer, now);
  return {
    weeks: rows,
    groups: groupsInWeek({ listed, weeks, weekNumber, thisWeek, work, ending, todayKey, programmePath: place.programmePath }),
    blank: null,
  };
}

/** Nobody reminded: the counts below read no reminder. */
const NOT_REMINDED = { last: new Map(), went: { threeDay: 0, oneDay: 0 } };

/**
 * EACH GROUP'S WEEK, COUNTED AS ITS OWN PAGE COUNTS IT: the people its page
 * lists for the week (the group's active places, its facilitators apart),
 * through the page's own view (`groupWeekWorkView`), whose rows the page's
 * "4 of 6 have done week 1" and its readings bar count (`countBuckets`).
 * Readings done is the readings bar's done; the week done is the week's.
 */
async function readWorkCounts(
  db: Firestore,
  records: RunRecords,
  weekNumber: number,
  viewer: OverviewViewer,
  now: Date,
): Promise<Map<string, GroupWorkCount>> {
  const out = new Map<string, GroupWorkCount>();
  const seatsOf = (group: RunRecords["groups"][number]) => {
    const facilitating = new Set(group.facilitatorUids);
    return records.enrolments.filter(
      (seat) => seat.groupId === group.id && seat.status === "active" && seat.role === "learner" && !facilitating.has(seat.uid),
    );
  };
  let reads: Awaited<ReturnType<typeof readGroupsWeek>>;
  try {
    reads = await readGroupsWeek(db, {
      run: records.run,
      groups: records.groups,
      weekNumber,
      // As the group's page asks: the places whose week is the group's.
      // The groups and places the tab has read already.
      liveGroups: records.groups,
      enrolments: records.enrolments,
      uidsOf: (groupId) => {
        const group = records.groups.find((each) => each.id === groupId);
        return group ? seatsOf(group).filter((seat) => ownGroupForWeek(seat, weekNumber) === groupId).map((seat) => seat.uid) : [];
      },
      now,
    });
  } catch (err) {
    console.error("[overview] the week's work could not be read", records.run.id, weekNumber, err);
    return out;
  }
  for (const group of records.groups) {
    const got = reads.get(group.id);
    if (!got || !got.ok) {
      out.set(group.id, got && !got.ok && got.why === "unpublished" ? { kind: "unpublished" } : { kind: "untracked" });
      continue;
    }
    // `told` decides only who has a Remind, which the Overview neither offers nor counts.
    const people = seatsOf(group).map((seat) => ({ uid: seat.uid, name: "", firstName: "", told: false }));
    const view = groupWeekWorkView(
      { read: got.read, reminded: NOT_REMINDED, automatic: { kind: "off" } },
      { viewerUid: viewer.uid, people, readsOwnWork: false, ownPeople: [], leadFirstName: null, now },
    );
    const readings = view.pieces.some((piece) => piece.key === "readings")
      ? doneCount(countBuckets(view.rows.map((row) => row.pieces.find((piece) => piece.key === "readings")?.bucket ?? "not-started")))
      : null;
    out.set(group.id, {
      kind: "counted",
      people: view.rows.length,
      readingsDone: readings,
      weekDone: doneCount(countBuckets(view.rows.map((row) => row.week.bucket))),
    });
  }
  return out;
}
