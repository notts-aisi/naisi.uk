import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import type { ChipTone } from "@/components/ui/Chip";
import { resolveWeekDoc } from "@/lib/courses/groupResolve";
import { loadWorkToRead, type WorkToRead } from "@/lib/courses/coursework/gridLoad";
import { londonClockLabel, londonDayLabel } from "@/lib/courses/londonLabels";
import { listGroups, readRunRecords, registerEnding, weeksOf, type GroupSessionFacts, type ListedGroup, type RunRecords } from "@/lib/courses/programmeAttendance";
import { onRegister, reachedWeeksOf, registerNotDoneTitle, weekReachedTitle } from "@/lib/courses/programmeOverview";
import { OPEN_REQUESTS, programmeRequestsWords } from "@/lib/courses/registerCorrection/pageWords";
import { requestsWaitingOnRunOnce } from "@/lib/courses/requests/home";
import { requestsForRunPath } from "@/lib/courses/requests/paths";
import { countRunReportsByWeek } from "@/lib/courses/sessionReports/readers";
import { addDaysToKey, daysBetween, londonDateKey } from "@/lib/courses/weekPlan";
import { OPEN_WEEK_ONE, WEEK_ONE_NOT_READY, weekOneLine } from "@/lib/courses/weekOneLine";
import { courseNudgeSessionWhere } from "@/lib/email/courseNudgeEmail";
import { namesInWords, weeklySlotWords } from "@/lib/courses/facilitatingEmail";
import { offerLinesOf } from "./offerLines";
import { noteLinesOf } from "./noteLines";
import type { SessionUser } from "@/lib/firebase/session";
import { campusForWeek, sessionModeForWeek } from "@/lib/firestore/courseGroups";
import { weekDocId } from "@/lib/firestore/courses";
import { readWeekTable } from "@/lib/surveys/checkIns/weekTable";
import { loadHomeFeedback, type HomeFeedbackCard } from "@/lib/surveys/feedbackTab/home";
import { applicationFormPath } from "../../editor/olderRounds";
import { NOT_ASKED } from "../../people/words";
import { isId } from "../../normalise";
import { INTAKE_APPLICATIONS_COLLECTION, isIdPart } from "../collections";
import { loadEverybodyOnIntake } from "../everybody/load";
import { readIntakeWaiting } from "../review/read";
import type { EverybodyView, FilterKey, PersonOnCourse } from "../everybody/model";
import {
  lineSentenceOf,
  milestonesOf,
  nextWeekStartsWords,
  weekOf,
  weekOffWords,
  type IntakeStage,
  type LineSentence,
  type Milestone,
  type SentenceFacts,
  type StandsFacts,
  type StandsWeek,
} from "../stands";
import { loadIntakeStanding } from "./standing";
import { loadIntakeSetUp } from "../setUp/load";
import {
  NOT_SET,
  NO_LIMIT,
  dayLabel,
  instantLabel,
  londonDayOf,
  opensLater,
  startedFromTitle,
  startedFromWords,
  switchedOnWords,
  type SettingRow,
} from "../setUp/model";
import {
  ONLY_AN_ADMIN_OPENS,
  afterOpeningWords,
  doneCount,
  openingWords,
  stepsOf,
  waitingTitle,
  waitingToOpen,
  type SetUpStep,
  type Waiting,
} from "../setUp/steps";

/**
 * AN INTAKE'S HOME, READ ON THE SERVER: the milestone line, Needs you, This
 * week and People, for an intake of a per-course term. Everything is worked
 * out from records that exist, at each load, and nothing is stored.
 *
 * ## Who is given it
 *
 * An admin, and the lead of THIS intake held to the lead's bar at the point of
 * use: the gate of the list of everybody on a course (`loadEverybodyOnIntake`,
 * which also refuses a view-as session by its marker before anything is
 * read). A reviewer is answered `not-yours` (the page sends them to their
 * queue); everybody else `none`. A programme on a combined form is answered
 * `combined`: its own address is its Overview.
 *
 * ## What a lead is shown, and what never leaves
 *
 * Only what the lead can already open on the intake's pages: the registers'
 * state and how many lines are set, the weeks' readiness, which groups have
 * a report in, the requests waiting that the Requests page shows them, and
 * the list of everybody with their roles. Of what a report says, only two
 * lines of Needs you (`./noteLines.ts`, through the notes' own reader and
 * gate): somebody noted twice as not having done the reading, by name, who
 * noted them and in which weeks; and a hand a facilitator asked for, with
 * what would help, as the reports page shows it to the same readers. A check-in's
 * count of answers is an admin's alone, group by group, as the Check-ins
 * view's table is (a lead reads check-ins a whole week at a time, never a
 * group's); a lead's This week has no check-in column and the answer to a
 * lead carries no count of one. Never an address, a name beside a check-in
 * answer, an application's answers, a score, anything a tool returned, a
 * conduct record or an access requirement: none of them is read here.
 *
 * ## What is read, for an intake of 40 people in 5 groups
 *
 * The standing (`./standing.ts`: the term, the course, the settings, the run,
 * its groups, at most one application); the list of everybody
 * (`loadEverybodyOnIntake`); once a run is under way, the run's records
 * (`readRunRecords`: its groups, seats, registers and the accounts they
 * name), the week docs the weeks' readiness asks, the run's reports
 * (counted) and the requests on the run; once a run exists, its sent reports
 * again through the notes' reader, with the registers of the sessions a
 * "Hadn’t done the reading" note is about, and the accounts the two lines
 * name; for an admin, the
 * check-ins of the week's sessions; while applications are taken, two
 * counts of the intake's applications, which read no application; once
 * applications are closed with nothing sent, how many still wait for a
 * decision, read as the Review tab reads it for a decider
 * (`readIntakeWaiting`, the number the menu's "Review N" says), and only
 * the number leaves.
 */

export type HomeReader = "admin" | "lead";

/** A line of Needs you: what needs doing, a line about it, and the way to where it is done. */
export type NeedLine = {
  key: string;
  /** What the dot beside it says: danger for something past due, warning for something waiting, accent for a decision. */
  tone: "danger" | "warning" | "accent";
  title: string;
  detail: string | null;
  action: { href: string; label: string };
  /**
   * A press drawn beside the link, where the line is done from Home itself:
   * the site's own route (built from ids) and how it is sent. Every route a
   * press sends to refuses a view-as session first
   * (`tests/impersonation-guard.test.mjs`).
   */
  press?: NeedPress;
};

/** A press on a line of Needs you: its words, the route it sends to, and whether it is drawn quietly, as a text button. */
export type NeedPress = { label: string; busy: string; failed: string; action: string; method: "POST" | "DELETE"; quiet?: true };

/** One group's session this week. */
export type ThisWeekRow = {
  groupId: string;
  group: string;
  /** The group's own page. */
  groupHref: string;
  /** "Mon 22 Feb, 5pm". */
  when: string;
  /** The room, "Online", or "". */
  room: string;
  /** Where its register is: a pill, or plain words. */
  register: { label: string; tone: ChipTone | null; dot: boolean };
  /** "4 of 5 answered", for an admin alone; null for a lead and where there is none. */
  checkIn: string | null;
  /** Whether the group's report on the week is in, once its session has ended; null before. */
  report: "in" | "not-yet" | null;
};

export type ThisWeekView = {
  /** The taught week under way, or null in a week off. */
  weekNumber: number | null;
  /** "Week {n} · {the week's own title}", or a week off's own name. */
  title: string;
  /** A row a group's session this week; none in a week off or a week no group meets. */
  rows: ThisWeekRow[];
  /** Under "No sessions this week": the day the next taught week starts, or null when none is ahead. */
  nextWeek: string | null;
  /** The check-in column is drawn: an admin's. */
  showsCheckIn: boolean;
  /** All groups, where every session is. */
  allHref: string;
};

/** One row of the People card. */
export type PeopleRow = {
  uid: string;
  name: string;
  pills: { label: string; tone: ChipTone }[];
  /** The group, "Not placed", "None" for staff with no group. */
  group: string;
  /** "Offered on Mon 18 Jan", or null. */
  note: string | null;
  /**
   * Their page on the course, for somebody with a place on it (the People
   * tab's rows, which are the only people that page shows); null for staff
   * who hold none, whose name is plain text.
   */
  href: string | null;
};

export type PeopleCard = {
  /** How many people Everybody holds: the number of rows the card could draw, every one of them counted once. */
  total: number;
  filters: { key: FilterKey; label: string; count: number }[];
  /** The first of Everybody's rows, in its order. */
  rows: PeopleRow[];
  /** "See everybody": the People tab, while Everybody holds more people than the card draws; null when it draws them all. */
  href: string | null;
};

/** One group, while groups are being made. */
export type GroupsCardRow = {
  groupId: string;
  group: string;
  groupHref: string;
  /** "Mondays at 5pm", or null while the group has no day and time. */
  when: string | null;
  /** The room, or null while it has none. */
  room: string | null;
  /** Who facilitates it, in a sentence, or "" for nobody. */
  facilitators: string;
  /** People placed in it, and its places, null for uncapped. */
  people: number;
  capacity: number | null;
};

/** The groups, while groups are being made and until week 1: in the place This week takes once a week is under way. */
export type GroupsCard = {
  /** "31 of 37 placed": of the people coming, how many are in a group. */
  placed: number;
  coming: number;
  rows: GroupsCardRow[];
  /** People in groups, where placing is done. */
  href: string;
};

export type IntakeHomeView = {
  reader: HomeReader;
  name: string;
  stage: IntakeStage;
  milestones: Milestone[];
  sentence: LineSentence;
  needsYou: NeedLine[];
  /** This week, while a week is under way; null otherwise. */
  thisWeek: ThisWeekView | null;
  /** The groups, while they are being made and until week 1; null otherwise. */
  groups: GroupsCard | null;
  /** Work to read, once a week is on the reading list (the Coursework grid's own loader); null otherwise. */
  workToRead: WorkToRead | null;
  /** Feedback, once a week's check-ins are fixed (`loadHomeFeedback`); null before. */
  feedback: HomeFeedbackCard | null;
  people: PeopleCard;
  /** While setting up, for an admin and the lead: the checklist, from the steps the guided page works out. */
  setUp: HomeSetUp | null;
};

/** The home's checklist while an intake is being set up: the guided page's steps, and what opening waits for. */
export type HomeSetUp = {
  /** The guided page; each step opens it at that step. */
  guided: string;
  steps: SetUpStep[];
  done: { done: number; of: number };
  /** What a first opening waits for; empty once nothing does, or for an intake people join by invitation. */
  waiting: Waiting[];
  /** "After that, people can apply from Mon 4 Jan, 9am. Nobody is emailed." */
  afterOpening: string;
  /** Whether the reader may open applications: an admin. */
  opens: boolean;
  /**
   * The card at the foot, about opening applications, or null when there is
   * nothing to say (a course joined by invitation, or one opened already):
   * its heading, what opening still waits for, its lines, and whether it
   * offers the way to open them (an admin, once nothing waits). Switched on to
   * open later, it says so, in the words the guided page and Settings use.
   */
  foot: { title: string | null; waiting: Waiting[]; lines: string[]; openLink: boolean } | null;
  /** The steps done, of all of them, and how many are left to do: the sentence under the line says them. */
  left: number;
  /** What applicants will see of the dates and places. */
  applicants: SettingRow[];
  /** The term it was started from, or null. */
  startedFrom: { title: string; words: string } | null;
};

export type HomeOutcome =
  | { status: "ok"; home: IntakeHomeView }
  | { status: "none" }
  | { status: "not-yours" }
  | { status: "combined" };

/** How many of the People card's rows are drawn before "See everybody". */
export const PEOPLE_ROWS = 7;

/** How pressing a line is, by what its dot says: past due, then waiting, then a decision. */
const PRESSING: Record<NeedLine["tone"], number> = { danger: 0, warning: 1, accent: 2 };

/** Needs you's lines, most pressing first; lines as pressing as each other keep the order they were found in. */
export function mostPressingFirst(lines: readonly NeedLine[]): NeedLine[] {
  return lines
    .map((line, at) => ({ line, at }))
    .sort((a, b) => PRESSING[a.line.tone] - PRESSING[b.line.tone] || a.at - b.at)
    .map(({ line }) => line);
}

/** The filters the card counts, in the order the card draws them, with their words. */
const CARD_FILTERS: { key: FilterKey; label: string }[] = [
  { key: "everybody", label: "Everybody" },
  { key: "participants", label: "Participants" },
  { key: "facilitators", label: "Facilitators" },
  { key: "reviewers", label: "Reviewers" },
  { key: "leads", label: "Leads" },
  { key: "admins", label: "Admins" },
];

// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------

/** A site admin's pill: the word the card's own Admins count uses, one of them. */
const ADMIN_PILL: { label: string; tone: ChipTone } = { label: "Admin", tone: "accent" };

/** The pills one person is drawn with: their roles in the rulings' tones, then where their place stands. */
export function pillsOf(person: PersonOnCourse): { label: string; tone: ChipTone }[] {
  const pills: { label: string; tone: ChipTone }[] = [];
  const holds = (kind: string) => person.roles.some((role) => role.kind === kind && ("standing" in role ? role.standing === "holds" : true));
  if (holds("lead")) pills.push({ label: "Lead", tone: "accent" });
  if (person.isAdmin) pills.push({ ...ADMIN_PILL });
  if (holds("reviewer")) pills.push({ label: "Reviewer", tone: "neutral" });
  if (holds("facilitator")) pills.push({ label: "Facilitator", tone: "live" });
  if (holds("cover")) pills.push({ label: "Cover", tone: "live" });
  for (const role of person.roles) {
    if (role.kind !== "participant") continue;
    const status = role.place.status;
    if (status === "gave-back" || status === "declined" || status === "withdrawn") continue;
    pills.push({ label: "Participant", tone: "neutral" });
    if (status === "offered" || status === "invited") pills.push({ label: status === "offered" ? "Offered" : "Invited", tone: "warning" });
    // Somebody put on the course by hand was never asked whether they are coming: the People tab's own words,
    // drawn quiet there, so the plain pill here, never "Coming".
    else if (status === "coming") pills.push(role.place.placeWithoutOffer ? { label: NOT_ASKED, tone: "neutral" } : { label: "Coming", tone: "success" });
    else if (status === "finished") pills.push({ label: "Finished", tone: "neutral" });
    else if (status === "left" || status === "taken-off") pills.push({ label: "Left", tone: "neutral" });
    if (role.place.marks.secondPlace) pills.push({ label: "Second course", tone: "outline" });
  }
  return pills;
}

function groupOf(person: PersonOnCourse): string {
  const place = person.roles.find((role) => role.kind === "participant");
  if (place && place.kind === "participant") return place.place.group?.name ?? "Not placed";
  const facilitating = person.roles.find((role) => role.kind === "facilitator");
  if (facilitating && facilitating.kind === "facilitator") return facilitating.groups.map((group) => group.name).join(", ") || "None";
  return "None";
}

function noteOf(person: PersonOnCourse): string | null {
  const place = person.roles.find((role) => role.kind === "participant");
  if (!place || place.kind !== "participant") return null;
  const { status, offeredOn } = place.place;
  if ((status === "offered" || status === "invited") && offeredOn) return `${status === "offered" ? "Offered" : "Invited"} on ${offeredOn.words}`;
  return null;
}

/**
 * Whether somebody has a place on the course: a participant's role, whatever
 * stands of it. The People tab lists exactly these people, and a person's
 * page shows nobody it does not list.
 */
const hasPlace = (person: PersonOnCourse) => person.roles.some((role) => role.kind === "participant");

/**
 * EVERYBODY, as the People card draws and counts it, from the list of
 * everybody: each person under its Everybody filter, in the list's order,
 * then each site admin who holds no role on the course (whom the list keeps
 * apart, `view.admins`), by name, with the Admin pill. The card's rows, its
 * total, its Everybody count and "Showing N of M" all come from this one
 * list, so the card never counts somebody it does not list.
 */
export function everybodyRowsOf(view: EverybodyView, base: string): PeopleRow[] {
  const onCourse = new Set(view.people.map((person) => person.uid));
  return [
    ...view.people
      .filter((person) => person.filters.includes("everybody"))
      .map((person) => ({
        uid: person.uid,
        name: person.name,
        pills: pillsOf(person),
        group: groupOf(person),
        note: noteOf(person),
        href: hasPlace(person) ? `${base}/people/${encodeURIComponent(person.uid)}` : null,
      })),
    ...view.admins
      .filter((admin) => !onCourse.has(admin.uid))
      .map((admin) => ({ uid: admin.uid, name: admin.name, pills: [{ ...ADMIN_PILL }], group: "None", note: null, href: null })),
  ];
}

/** The People card: counts by role, then the first rows of Everybody, never an address. */
export function peopleCardOf(view: EverybodyView, base: string): PeopleCard {
  const everybody = everybodyRowsOf(view, base);
  const total = everybody.length;
  return {
    total,
    filters: CARD_FILTERS.map(({ key, label }) => ({ key, label, count: key === "everybody" ? total : view.counts[key] })),
    rows: everybody.slice(0, PEOPLE_ROWS),
    href: total > PEOPLE_ROWS ? `${base}/people` : null,
  };
}

/** Who is coming, and of them who is in a group, by the list's own places. */
function placingOf(view: EverybodyView): { coming: number; placed: number } {
  let coming = 0;
  let placed = 0;
  for (const person of view.people) {
    for (const role of person.roles) {
      if (role.kind !== "participant") continue;
      if (role.place.status === "coming") coming += 1;
      if (role.place.status === "placed") {
        coming += 1;
        placed += 1;
      }
    }
  }
  return { coming, placed };
}

// ---------------------------------------------------------------------------
// The run's week: This week and the lines of Needs you it gives
// ---------------------------------------------------------------------------

/** "Mon 22 Feb, 5pm" for a session, or its day alone with no time. */
function whenOf(facts: GroupSessionFacts): string {
  return facts.startsAt ? `${londonDayLabel(facts.startsAt)}, ${londonClockLabel(facts.startsAt)}` : "";
}

/** Where a session's register stands, as This week's Register column says it. */
function registerOf(entry: ListedGroup, facts: GroupSessionFacts, weekNumber: number, listed: readonly ListedGroup[], ending: string, now: Date): ThisWeekRow["register"] {
  const today = londonDateKey(now);
  if (!facts.held) return { label: "Not held", tone: "neutral", dot: false };
  if (facts.finished) return { label: ending === "pushed" ? "Pushed" : "Finished", tone: "success", dot: false };
  if (facts.ended) {
    if (!facts.owed) return { label: "Not held", tone: "neutral", dot: false };
    const counts = onRegister(entry, weekNumber, listed);
    return { label: `${counts.marked} of ${counts.of} set`, tone: "warning", dot: false };
  }
  if (facts.started) return { label: "Now", tone: "live", dot: true };
  const key = facts.session.dateKey;
  if (key === today) return { label: facts.tag === "tonight" ? "Tonight" : "Today", tone: "live", dot: true };
  if (key === addDaysToKey(today, 1)) return { label: "Tomorrow", tone: null, dot: false };
  const days = key ? daysBetween(today, key) : 0;
  return { label: days > 1 ? `In ${days} days` : "", tone: null, dot: false };
}

type RunReading = {
  records: RunRecords;
  listed: ListedGroup[];
  ending: "finished" | "pushed";
};

/**
 * THIS WEEK: the run's own week (`weekOf`, the week the head and the line
 * say). In a taught week, a row for each group's session of it, in the order
 * they start; in a week off, no row and nothing about any session read, and
 * the day the next taught week starts.
 */
async function thisWeekOf(
  db: Firestore,
  reading: RunReading,
  week: StandsWeek,
  facts: StandsFacts,
  reader: HomeReader,
  base: string,
  now: Date,
): Promise<ThisWeekView> {
  const nextWeek = nextWeekStartsWords(facts, now);
  const allHref = `${base}/groups/sessions`;
  const weekNumber = week.weekNumber;
  if (weekNumber === null) {
    return { weekNumber: null, title: weekOffWords(week), rows: [], nextWeek, showsCheckIn: false, allHref };
  }
  const { records, listed, ending } = reading;
  const [theme, reports, table] = await Promise.all([
    resolveWeekDoc(db, records.run.id, null, weekDocId(weekNumber)).then((found) => found.week?.title.trim() || null),
    countRunReportsByWeek(db, records.run.id),
    // How many answered each group's check-in: the Check-ins view's table, an admin's alone.
    reader === "admin" ? readWeekTable(db, { records, weekNumber, now }) : Promise.resolve(null),
  ]);
  const withReport = new Set(reports.find((week) => week.weekNumber === weekNumber)?.groupIds ?? []);
  const answered = new Map((table?.rows ?? []).map((row) => [`${row.groupId}__${row.sessionKey}`, row.answered] as const));
  const rows: (ThisWeekRow & { at: number })[] = [];
  for (const entry of listed) {
    const facts = entry.sessions.get(weekNumber);
    if (!facts) continue;
    const { group } = entry;
    rows.push({
      at: facts.startsAt?.getTime() ?? Number.MAX_SAFE_INTEGER,
      groupId: group.id,
      group: group.name,
      groupHref: `${base}/groups/${encodeURIComponent(group.id)}`,
      when: whenOf(facts),
      room: courseNudgeSessionWhere(facts.session.session, sessionModeForWeek(group, facts.session.weekId), campusForWeek(group, facts.session.weekId)),
      register: registerOf(entry, facts, weekNumber, listed, ending, now),
      checkIn: reader === "admin" ? (answered.get(`${group.id}__${facts.session.sessionKey}`) || null) : null,
      report: facts.ended && facts.held ? (withReport.has(group.id) ? "in" : "not-yet") : null,
    });
  }
  rows.sort((a, b) => a.at - b.at);
  return {
    weekNumber,
    title: theme ? `Week ${weekNumber} · ${theme}` : `Week ${weekNumber}`,
    rows: rows.map(({ at: _at, ...row }) => row),
    nextWeek,
    showsCheckIn: reader === "admin",
    allHref,
  };
}

/** Needs you's lines from the run: registers not finished, then weeks not ready. */
async function runLines(db: Firestore, reading: RunReading, stage: IntakeStage, base: string): Promise<NeedLine[]> {
  const { records, listed, ending } = reading;
  const out: NeedLine[] = [];
  for (const entry of listed) {
    const unfinished = [...entry.sessions.values()]
      .filter((facts) => facts.tag === "not-finished")
      .sort((a, b) => a.session.weekNumber - b.session.weekNumber);
    for (const facts of unfinished) {
      const counts = onRegister(entry, facts.session.weekNumber, listed);
      out.push({
        key: `register-${entry.group.id}-${facts.session.sessionKey}`,
        tone: "danger",
        title: registerNotDoneTitle(entry.group.name, facts.session.dateKey, ending),
        detail: `${counts.marked} of ${counts.of} ${counts.of === 1 ? "line" : "lines"} set.`,
        action: { href: `${base}/groups/${encodeURIComponent(entry.group.id)}?take=${facts.session.weekNumber}`, label: "Open the register" },
      });
    }
  }
  // Week 1 before any group has met, and a week not published that a group has reached.
  const anyMet = listed.some((entry) => [...entry.sessions.values()].some((facts) => facts.started));
  const planHasWeekOne = records.run.weekPlan.some((entry) => entry.kind === "week" && entry.weekNumber === 1);
  if (!anyMet && planHasWeekOne && (stage === "placing" || stage === "groups-out")) {
    const says = weekOneLine((await resolveWeekDoc(db, records.run.id, null, weekDocId(1))).week);
    if (!says.ready) {
      out.push({ key: "week-1", tone: "warning", title: WEEK_ONE_NOT_READY, detail: says.detail, action: { href: `${base}/weeks/${weekDocId(1)}`, label: OPEN_WEEK_ONE } });
    }
  }
  for (const [weekNumber, found] of await reachedWeeksOf(db, records.run.id, listed)) {
    out.push({
      key: `week-${weekNumber}`,
      tone: "warning",
      title: weekReachedTitle(weekNumber, found.names),
      detail: null,
      action: { href: `${base}/weeks/${weekDocId(weekNumber)}`, label: `Open week ${weekNumber}` },
    });
  }
  return out;
}

/** The groups while they are being made: each with its time, room, facilitators and how many are in it. */
function groupsCardOf(reading: RunReading, placing: { coming: number; placed: number }, base: string): GroupsCard {
  const placedIn = new Map<string, number>();
  for (const seat of reading.records.enrolments) {
    if (seat.status !== "active" || !seat.groupId) continue;
    placedIn.set(seat.groupId, (placedIn.get(seat.groupId) ?? 0) + 1);
  }
  return {
    placed: placing.placed,
    coming: placing.coming,
    rows: reading.listed.map(({ group, facilitators }) => ({
      groupId: group.id,
      group: group.name,
      groupHref: `${base}/groups/${encodeURIComponent(group.id)}`,
      when: weeklySlotWords(group.session),
      room: group.session.location.trim() || null,
      facilitators: namesInWords(facilitators.map((person) => person.name)),
      people: placedIn.get(group.id) ?? 0,
      capacity: group.capacity,
    })),
    href: `${base}/groups`,
  };
}

// ---------------------------------------------------------------------------
// The applications, counted without being read
// ---------------------------------------------------------------------------

/** How many of the intake's applications are at one stage (sent, or started and not sent), counted by the database: none is read. */
async function countAtStage(db: Firestore, termId: string, intakeId: string, stage: "sent" | "started"): Promise<number> {
  const snap = await db
    .collection(INTAKE_APPLICATIONS_COLLECTION)
    .where("termId", "==", termId)
    .where("intakeId", "==", intakeId)
    .where("stage", "==", stage)
    .count()
    .get();
  return snap.data().count;
}

/**
 * How many places were given by hand on the intake, counted by the database: none is read. Such a record is stored
 * `started` and is no application (`via: "hand"`), so it is taken off the count of people who have started one.
 */
async function countStartedByHand(db: Firestore, termId: string, intakeId: string): Promise<number> {
  const snap = await db
    .collection(INTAKE_APPLICATIONS_COLLECTION)
    .where("termId", "==", termId)
    .where("intakeId", "==", intakeId)
    .where("stage", "==", "started")
    .where("via", "==", "hand")
    .count()
    .get();
  return snap.data().count;
}

/** How many of the intake's sent applications came by its deadline, or after it, counted by the database: none is read. */
async function countSentBy(db: Firestore, termId: string, intakeId: string, afterDeadline: boolean): Promise<number> {
  const snap = await db
    .collection(INTAKE_APPLICATIONS_COLLECTION)
    .where("termId", "==", termId)
    .where("intakeId", "==", intakeId)
    .where("stage", "==", "sent")
    .where("afterDeadline", "==", afterDeadline)
    .count()
    .get();
  return snap.data().count;
}

// ---------------------------------------------------------------------------
// The home
// ---------------------------------------------------------------------------

/**
 * The checklist, from the guided page's own reading (`loadIntakeSetUp`, which
 * asks the reader's role on the intake again) and its worked-out steps, so
 * the home and the guided page never disagree about a step.
 */
async function homeSetUpOf(db: Firestore, user: SessionUser, termId: string, intakeId: string, base: string, now: Date): Promise<HomeSetUp | null> {
  const read = await loadIntakeSetUp(db, user, termId, intakeId, now);
  if (read.status !== "ok") return null;
  const { view } = read;
  const steps = stepsOf(view);
  const admin = view.reader === "admin";
  const draft = view.applications === "draft" && view.joinMode !== "invitation";
  const waiting = view.applications === "draft" ? waitingToOpen(view) : [];
  const after = afterOpeningWords(view.opensAt, now, instantLabel);
  // One story about opening: not switched on (what it waits for, then who opens it), switched on with the
  // day ahead (as the guided page and Settings say it), and nothing here once they are open.
  const foot: HomeSetUp["foot"] = opensLater(view)
    ? { title: null, waiting: [], lines: [switchedOnWords(view, now)], openLink: false }
    : !draft
      ? null
      : waiting.length > 0
        ? { title: waitingTitle(waiting.length), waiting, lines: admin ? [after] : [ONLY_AN_ADMIN_OPENS, after], openLink: false }
        : admin
          ? { title: "Open applications", waiting: [], lines: [openingWords(view.opensAt, now, instantLabel)], openLink: true }
          : { title: null, waiting: [], lines: [ONLY_AN_ADMIN_OPENS, after], openLink: false };
  return {
    guided: `${base}/set-up`,
    steps,
    done: doneCount(steps),
    waiting,
    afterOpening: after,
    // Only a draft is opened from here: one switched on already opens on its day.
    opens: admin && view.applications === "draft",
    foot,
    left: steps.filter((step) => step.state === "to-do").length,
    applicants: [
      { label: "Applications open", value: londonDayOf(view.opensAt) ?? NOT_SET },
      { label: "Apply by", value: instantLabel(view.applyBy) ?? NOT_SET },
      { label: "Decisions by", value: dayLabel(view.resultsBy) ?? NOT_SET },
      { label: "Week 1", value: view.week1 ? `From ${dayLabel(view.week1)}` : NOT_SET },
      { label: "Places", value: view.places !== null ? String(view.places) : view.peoplePerGroup !== null ? NO_LIMIT : NOT_SET },
    ],
    startedFrom: view.startedFrom
      ? { title: startedFromTitle(view.startedFrom.termLabel), words: startedFromWords(view.termLabel, view.startedFrom) }
      : null,
  };
}

export async function loadIntakeHome(
  db: Firestore,
  user: SessionUser,
  termId: string,
  intakeId: string,
  now: Date = new Date(),
): Promise<HomeOutcome> {
  if (!isId(termId) || !isIdPart(intakeId)) return { status: "none" };
  // Who may, before anything about the intake's people is read: the list's own gate, a view-as session refused.
  const everybody = await loadEverybodyOnIntake(db, user, termId, intakeId, now);
  if (everybody.status !== "ok") return { status: everybody.status };
  const { view } = everybody;
  if (view.termKind !== "per-course") return { status: "combined" };
  const reader: HomeReader = view.reader;

  const standing = await loadIntakeStanding(db, { round: { id: termId } }, intakeId, reader, now);
  if (!standing) return { status: "none" };
  const { facts, stage, run } = standing;
  const base = `${applicationFormPath(termId)}/programmes/${intakeId}`;

  // The run's records, once anything of the run can be under way.
  const reading: RunReading | null =
    run && (stage === "placing" || stage === "groups-out" || stage === "weeks" || stage === "finished")
      ? await readRunRecords(db, run.id).then((records) => {
          if (!records) return null;
          // The intake's Home is its lead's and admins': staff of the intake, named everybody placed.
          const viewer = { isAdmin: reader === "admin", role: user.role, staff: true };
          const listed = listGroups(records, viewer, now, weeksOf(records));
          return { records, listed, ending: registerEnding(records.switches) };
        })
      : null;

  // The week under way, as the head and the line say it (a week off included); null outside the weeks.
  const week = weekOf(facts, now);
  const thisWeek = reading && week ? await thisWeekOf(db, reading, week, facts, reader, base, now) : null;
  const workToRead = run && (stage === "weeks" || stage === "finished") ? await loadWorkToRead(db, user, termId, intakeId, now) : null;
  // Feedback's card, its own read: the newest week whose check-ins are fixed, after this page's gate.
  const feedback = run && (stage === "weeks" || stage === "finished") ? await loadHomeFeedback(db, user, { termId, intakeId, runId: run.id, now }) : null;

  // Needs you, gathered here and handed over most pressing first (`mostPressingFirst`).
  const needsYou: NeedLine[] = reading ? await runLines(db, reading, stage, base) : [];
  const waiting = run ? await requestsWaitingOnRunOnce(db, user, run.id, { excused: reader === "admin" }) : 0;
  if (waiting > 0 && run) {
    needsYou.push({ key: "requests", tone: "accent", title: programmeRequestsWords(waiting), detail: null, action: { href: requestsForRunPath(run.id), label: OPEN_REQUESTS } });
  }
  // Offers nobody has answered, from the list already read: each goes to the Offers view.
  needsYou.push(...offerLinesOf(view.people, user.uid, londonDateKey(now), `${base}/offers`));
  // After a second "Hadn’t done the reading" note, and a hand a facilitator asked for: the notes' own reader and gate.
  if (run) needsYou.push(...(await noteLinesOf(db, user, { runId: run.id, termId, intakeId, base })));
  const placing = placingOf(view);
  const toPlace = placing.coming - placing.placed;
  if (run && toPlace > 0 && stage !== "finished" && stage !== "over" && stage !== "cancelled") {
    needsYou.push({
      key: "to-place",
      tone: "warning",
      title: toPlace === 1 ? "1 person isn’t in a group yet" : `${toPlace} people aren’t in a group yet`,
      detail: null,
      action: { href: `${base}/groups`, label: toPlace === 1 ? "Place them" : `Place the ${toPlace}` },
    });
  }

  // The checklist while it is set up, read before the sentence, which says how far it has come.
  const setUp = stage === "setting-up" ? await homeSetUpOf(db, user, termId, intakeId, base, now) : null;

  // The sentence's counts, read only at the stage that says them.
  const said: SentenceFacts = {};
  if (setUp) said.setUp = { done: setUp.done.done, of: setUp.done.of, left: setUp.left };
  if (stage === "applying") {
    const [sent, started, byHand] = await Promise.all([
      countAtStage(db, termId, intakeId, "sent"),
      countAtStage(db, termId, intakeId, "started"),
      countStartedByHand(db, termId, intakeId),
    ]);
    // A place given by hand is no application started: never in "and M more people have started".
    said.applications = { sent, started: Math.max(0, started - byHand) };
  } else if (stage === "rolling") {
    const [early, later] = await Promise.all([
      countSentBy(db, termId, intakeId, false),
      countSentBy(db, termId, intakeId, true),
    ]);
    said.rounds = { early, later };
  } else if (stage === "closed") {
    // How many still wait for a decision: the Review tab's own number for a decider, which the menu's "Review N" says.
    said.undecided = await readIntakeWaiting(db, user, termId, intakeId);
  } else if (stage === "placing") {
    said.placing = placing;
  } else if (thisWeek && thisWeek.weekNumber !== null) {
    const today = londonDateKey(now);
    const tomorrow = addDaysToKey(today, 1);
    let met = 0;
    let next: { group: string; at: Date } | null = null;
    for (const entry of reading?.listed ?? []) {
      const sessionFacts = entry.sessions.get(thisWeek.weekNumber);
      if (!sessionFacts?.startsAt || !sessionFacts.held) continue;
      if (sessionFacts.started) met += 1;
      else if ((sessionFacts.session.dateKey === today || sessionFacts.session.dateKey === tomorrow) && (!next || sessionFacts.startsAt < next.at)) {
        next = { group: entry.group.name, at: sessionFacts.startsAt };
      }
    }
    said.thisWeek = { met, of: thisWeek.rows.length, next };
  }

  return {
    status: "ok",
    home: {
      reader,
      name: standing.view.name,
      stage,
      milestones: milestonesOf(facts, now, { toPlace: run ? toPlace : null }),
      sentence: lineSentenceOf(facts, now, said),
      needsYou: mostPressingFirst(needsYou),
      thisWeek,
      groups: reading && (stage === "placing" || stage === "groups-out") ? groupsCardOf(reading, placing, base) : null,
      workToRead,
      feedback,
      people: peopleCardOf(view, base),
      setUp,
    },
  };
}
