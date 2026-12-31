import { countsFromArchivedGroup } from "@/lib/courses/archivedWeeks";
import { peopleDueAt, placesLeft } from "@/lib/courses/dueAt/roster";
import { countsInFigures, weekLineOf, type LinePlace, type LineReads, type WeekLine } from "@/lib/courses/dueAt/line";
import { weekHasSession } from "@/lib/courses/dueAt/noSession";
import { registerOwed } from "@/lib/courses/groupArchive/restored";
import { resolveSessions, sessionInstants, type ResolvedSession } from "@/lib/courses/sessions";
import { addDaysToKey, londonDateKey } from "@/lib/courses/weekPlan";
import { attendanceDocId, joinedOnline, type CourseAttendanceDoc } from "@/lib/firestore/courseAttendance";
import type { CourseEnrolmentDoc } from "@/lib/firestore/courseEnrolments";
import type { CourseGroupDoc } from "@/lib/firestore/courseGroups";
import type { CourseRunDoc } from "@/lib/firestore/courses";
import { accountNamesOf, nameForViewer } from "@/lib/names/staffName";
import {
  cellWords,
  groupShortWords,
  groupSlotWords,
  personWeekWords,
  noSessionCellWords,
  noSessionHeadWords,
  soFarWords,
  weekHeadWords,
  type CellFacts,
  type PersonWeekFacts,
} from "./words";

/**
 * AN INTAKE'S SESSIONS TAB, WORKED OUT ONCE: every session of the intake's
 * run, group by week (By session), and every participant's weeks (By
 * person), for its lead and admins. Pure: the records are read already
 * (`./load.ts`), and the clock is the `now` handed in.
 *
 * ── COUNTED BY THE ONE RULE ─────────────────────────────────────────────────
 * Who is due at a session is `peopleDueAt`; a person's week, and whether they
 * came, is their one line that week, `weekLineOf` (`src/lib/courses/dueAt/`).
 * So a register not finished counts nothing yet, and a person counts once a
 * week, at the session they were due at, wherever that was. Nothing here
 * reads a place's record of groups by week or its visits: the rule does.
 *
 * A week a person spent in a group ARCHIVED SINCE is read from that group's
 * finished registers of sessions held, and from nothing else of it
 * (`countsFromArchivedGroup`), as the person page and who finished read it:
 * such a week is their mark there, and counts. Its other weeks have no
 * session to be due at.
 *
 * ── WHO IS COUNTED ──────────────────────────────────────────────────────────
 * The active places the register itself lists for this reader, handed in as
 * `shown` by the loader, which asks the register's own rule where the places
 * are read (`listGroups`: told their group unless the reader is an admin, and
 * named to the intake's staff, asked people included). Whether a session is
 * full counts every active place, as places at a session always have
 * (`placesLeft`), so a group's head says when somebody placed in it is left
 * out because they have not been told their group (`notTold`, the lister's
 * own answer), and says a group is empty only when no active place is in it.
 *
 * ── THE COLUMNS ─────────────────────────────────────────────────────────────
 * Every taught week of the run's plan, and of a group's own calendar. Weeks
 * the plan says have no session (`weekHasSession`), where no group meets
 * either, are project weeks, and weeks of them side by side are one column
 * on By session. By person draws no column for them (`personColumnsOf`): a
 * person has no word for a week with no session.
 *
 * ── A REGISTER NOT OWED ──────────────────────────────────────────────────────
 * A session that ended with no finished register is "Not finished" only when
 * a register is owed for it (`registerOwed`, the question every reader of an
 * unfinished register asks): one that passed while its group was archived is
 * "Not held", as the Overview says it, for its cell and for everybody's week.
 * Nobody met, and nobody is asked for it; it counts for nobody either way.
 *
 * Everything the page hands on is plain data: strings, numbers and booleans.
 */

/** A session starting at or after this London wall clock (minutes) is "Tonight"; earlier, "Today", as the Attendance grid says it. */
const EVENING_FROM = 17 * 60;

/** Whose names rule the names are drawn by (`nameForViewer`). */
export type SessionsViewer = { role?: string | null };

export type SessionsTabInput = {
  run: CourseRunDoc;
  /** The run's groups that still meet, in the order every tab lists them. */
  groups: readonly CourseGroupDoc[];
  /**
   * The run's archived groups that a place's record of groups by week names (`readRunRecords`): read only for
   * the weeks the record gives them, and only their finished registers of sessions held.
   */
  archivedGroups?: readonly CourseGroupDoc[];
  /** Every learner place on the run, whatever its state. */
  enrolments: readonly CourseEnrolmentDoc[];
  /** The uids of the places the register lists for this reader (told, unless an admin; named to staff). */
  shown: ReadonlySet<string>;
  /** The ids of the groups the register leaves somebody placed out of for this reader, not told their group yet. Never for an admin. */
  notTold?: ReadonlySet<string>;
  /** Every register of the run, by its document id. */
  registers: ReadonlyMap<string, CourseAttendanceDoc>;
  /** The accounts of the run's people, by uid. */
  accounts: ReadonlyMap<string, Record<string, unknown>>;
  /** Each group's facilitators who stand behind the role, by the names rule for this reader, by group id. */
  facilitators: ReadonlyMap<string, readonly string[]>;
  /** The intake's own address, with no trailing slash: every register link is under it. */
  base: string;
  viewer: SessionsViewer;
  /** The run's current week while it is in a taught week, else null, as the loader asks the run's own calendar. */
  thisWeek: number | null;
};

export type SessionsColumn = {
  key: string;
  head: string;
  /** The run's current week. */
  now: boolean;
  /** Weeks with no session, drawn as one column. */
  project: boolean;
  weeks: number[];
};

/** How a cell or a word is drawn beside its words: never the only signal. */
export type SessionsTone = "warn" | "live" | "online" | "away" | "missed" | "quiet" | null;

export type SessionsCell = {
  head: string;
  detail: string | null;
  tone: SessionsTone;
  /** The session's register, or null for a column with no session. */
  href: string | null;
};

export type SessionsGroupRow = {
  id: string;
  name: string;
  slot: string | null;
  facilitators: string;
  /**
   * What the group's head says of who is placed in it: `nobody` when no active place is in it (as places count);
   * `none-told` when people are placed and this reader is shown none, because none has been told their group;
   * `some-not-told` when this reader is shown some and somebody placed is left out, not told; null otherwise.
   */
  placed: "nobody" | "none-told" | "some-not-told" | null;
  cells: SessionsCell[];
};

export type SessionsPersonWeek = { word: string; tone: SessionsTone; href: string | null };

export type SessionsPersonRow = {
  uid: string;
  name: string;
  groupId: string;
  group: string;
  /** One a column of `personColumnsOf(columns)`: no project weeks. */
  weeks: SessionsPersonWeek[];
  soFar: string;
  inPerson: number;
  /** Due at another group's session in the run's current week. */
  swap: boolean;
};

export type SessionsTabModel = {
  columns: SessionsColumn[];
  groups: SessionsGroupRow[];
  /** Swaps this week first, then by surname. */
  people: SessionsPersonRow[];
  /** The groups a person can be filtered by, in the tab's order. */
  groupChoices: { id: string; name: string }[];
  projectWeeks: number[];
  thisWeek: number | null;
};

/** The columns: every taught week in order, weeks with no session side by side as one. */
export function sessionsColumns(run: CourseRunDoc, groups: readonly CourseGroupDoc[], thisWeek: number | null): { columns: SessionsColumn[]; projectWeeks: number[] } {
  const met = new Set<number>();
  for (const session of resolveSessions(run, null)) met.add(session.weekNumber);
  for (const group of groups) for (const session of resolveSessions(run, group)) met.add(session.weekNumber);
  const none = new Set<number>();
  for (const entry of run.weekPlan) {
    if (entry.kind !== "week" || !Number.isInteger(entry.weekNumber) || entry.weekNumber < 1) continue;
    if (!weekHasSession(entry) && !met.has(entry.weekNumber)) none.add(entry.weekNumber);
  }
  const all = [...new Set([...met, ...none])].sort((a, b) => a - b);
  const columns: SessionsColumn[] = [];
  for (const weekNumber of all) {
    const last = columns[columns.length - 1];
    if (none.has(weekNumber)) {
      if (last?.project && last.weeks[last.weeks.length - 1] === weekNumber - 1) {
        last.weeks.push(weekNumber);
        last.key = `p${last.weeks[0]}-${weekNumber}`;
        last.head = noSessionHeadWords(last.weeks);
      } else {
        columns.push({ key: `p${weekNumber}`, head: noSessionHeadWords([weekNumber]), now: false, project: true, weeks: [weekNumber] });
      }
      continue;
    }
    columns.push({ key: `w${weekNumber}`, head: weekHeadWords(weekNumber, weekNumber === thisWeek), now: weekNumber === thisWeek, project: false, weeks: [weekNumber] });
  }
  return { columns, projectWeeks: [...none].sort((a, b) => a - b) };
}

/** By person's columns: the taught weeks with a session, never a column of project weeks. */
export function personColumnsOf<T extends Pick<SessionsColumn, "project">>(columns: readonly T[]): T[] {
  return columns.filter((column) => !column.project);
}

function minutesOf(clock: string): number {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(clock);
  return match ? Number(match[1]) * 60 + Number(match[2]) : -1;
}

/** A register link: a page of this site written out from ids, never from stored text. */
function registerHref(base: string, groupId: string, sessionKey: string): string {
  return `${base}/groups/${encodeURIComponent(groupId)}/register?session=${encodeURIComponent(sessionKey)}`;
}

/** The surname a list is sorted by: the last word of the full name. */
function surnameOf(data: Record<string, unknown> | undefined, shown: string): string {
  const full = accountNamesOf(data ?? {}).full ?? shown;
  const words = full.trim().split(/\s+/);
  return words[words.length - 1] ?? "";
}

/** One group's sessions, a week each (the first of the week). */
function sessionsByWeek(run: CourseRunDoc, group: CourseGroupDoc): Map<number, ResolvedSession> {
  const out = new Map<number, ResolvedSession>();
  for (const session of resolveSessions(run, group)) {
    if (session.occurrence === 1 && !out.has(session.weekNumber)) out.set(session.weekNumber, session);
  }
  return out;
}

/** The clock's facts about one session. */
type Clock = { todayKey: string; tomorrowKey: string; now: Date; thisWeek: number | null };

/** When a session still to come is, as a cell and a word say it, or null for a later week's. */
function soonOf(session: ResolvedSession, clock: Clock): "tonight" | "today" | "tomorrow" | "day" | null {
  if (session.dateKey === clock.todayKey) return minutesOf(session.session.startTimeLocal) >= EVENING_FROM ? "tonight" : "today";
  if (session.dateKey === clock.tomorrowKey) return "tomorrow";
  if (session.weekNumber === clock.thisWeek) return "day";
  return null;
}

export function buildSessionsTab(input: SessionsTabInput, now: Date): SessionsTabModel {
  const { run, groups, enrolments, registers, accounts, facilitators, base, viewer } = input;
  const listed = input.shown;
  const thisWeek = input.thisWeek;
  const todayKey = londonDateKey(now);
  const clock: Clock = { todayKey, tomorrowKey: addDaysToKey(todayKey, 1), now, thisWeek };
  const { columns, projectWeeks } = sessionsColumns(run, groups, thisWeek);

  const live = new Map(groups.map((group) => [group.id, group]));
  const sessions = new Map(groups.map((group) => [group.id, sessionsByWeek(run, group)]));
  const resolved = new Map(groups.map((group) => [group.id, resolveSessions(run, group)]));
  const registerOf = (groupId: string, weekNumber: number, occurrence = 1) => registers.get(attendanceDocId(run.id, groupId, weekNumber, occurrence)) ?? null;
  // A group archived since: only its sessions whose register was finished and says they were held, as the person
  // page and who finished read it. A group also among the live ones is theirs.
  const archived = new Map(
    (input.archivedGroups ?? [])
      .filter((group) => !live.has(group.id))
      .map((group) => [
        group.id,
        resolveSessions(run, group).filter((session) => countsFromArchivedGroup(session, registerOf(group.id, session.weekNumber, session.occurrence))),
      ]),
  );

  // Every active place counts towards places; the places this reader is shown are who is due and who is a row.
  const active = enrolments.filter((place) => place.status === "active" && place.uid !== "");
  const shown = active.filter((place) => listed.has(place.uid));

  /** One person's reads for the line: a group's own sessions (an archived group's that still count, above) and the register's line. */
  const readsFor = (uid: string): LineReads => ({
    sessionsOf: (groupId) => resolved.get(groupId) ?? archived.get(groupId) ?? null,
    registerOf: (groupId, session) => {
      const register = registerOf(groupId, session.weekNumber, session.occurrence);
      if (!register) return null;
      return {
        held: register.held,
        pushedAt: register.pushedAt instanceof Date ? register.pushedAt : null,
        status: register.records[uid] ?? null,
        online: joinedOnline(register, uid),
      };
    },
  });
  const lines = new Map<string, Map<number, WeekLine>>();
  const lineOf = (place: LinePlace & { uid: string }, weekNumber: number): WeekLine => {
    let byWeek = lines.get(place.uid);
    if (!byWeek) lines.set(place.uid, (byWeek = new Map()));
    let line = byWeek.get(weekNumber);
    if (!line) byWeek.set(weekNumber, (line = weekLineOf(place, weekNumber, readsFor(place.uid))));
    return line;
  };

  /** What a group's head says of who is placed in it (`SessionsGroupRow.placed`). */
  const placedOf = (groupId: string): SessionsGroupRow["placed"] => {
    if (!active.some((place) => place.groupId === groupId)) return "nobody";
    if (!input.notTold?.has(groupId)) return null;
    return shown.some((place) => place.groupId === groupId) ? "some-not-told" : "none-told";
  };

  // ── By session ─────────────────────────────────────────────────────────────
  const groupRows: SessionsGroupRow[] = groups.map((group) => {
    const byWeek = sessions.get(group.id) ?? new Map<number, ResolvedSession>();
    const cells = columns.map((column): SessionsCell => {
      if (column.project) return { head: noSessionCellWords(column.weeks), detail: null, tone: "quiet", href: null };
      const weekNumber = column.weeks[0];
      const session = byWeek.get(weekNumber);
      if (!session) return { ...cellWords({ state: "no-session" }), tone: "quiet", href: null };
      const href = registerHref(base, group.id, session.sessionKey);
      const register = registerOf(group.id, weekNumber);
      const dueUids = new Set(peopleDueAt(shown, { groupId: group.id, weekNumber }));
      const due = shown.filter((place) => dueUids.has(place.uid));
      const held = !session.cancelled && (register ? register.held : true);
      const finished = register?.pushedAt instanceof Date;
      const { startsAt, endsAt } = sessionInstants(session);
      const ended = endsAt !== null && endsAt.getTime() <= now.getTime();
      let facts: CellFacts;
      let tone: SessionsTone = null;
      if (!held) {
        facts = { state: "not-held" };
        tone = "quiet";
      } else if (finished) {
        const counted = due.map((place) => lineOf(place, weekNumber)).filter((line) => line.groupId === group.id && countsInFigures(line.kind));
        facts = { state: "finished", came: counted.filter((line) => line.kind === "in-room" || line.kind === "online").length, of: counted.length };
      } else if (ended && !registerOwed(group, startsAt)) {
        // It passed while the group was archived: nobody met, and nobody is asked for its register.
        facts = { state: "not-held" };
        tone = "quiet";
      } else if (ended || (startsAt === null && register !== null)) {
        facts = { state: "not-finished", set: due.filter((place) => register?.records[place.uid]).length, due: due.length, dateKey: session.dateKey };
        tone = "warn";
      } else {
        const when = startsAt === null ? null : soonOf(session, clock);
        if (when === null) {
          facts = { state: "to-come" };
        } else {
          const left = placesLeft(group, active, weekNumber);
          facts = { state: "soon", when, dateKey: session.dateKey, startTimeLocal: session.session.startTimeLocal, due: due.length, full: left !== null && left <= 0 };
          tone = when === "tonight" || when === "today" ? "live" : null;
        }
      }
      return { ...cellWords(facts), tone, href };
    });
    return {
      id: group.id,
      name: group.name,
      slot: groupSlotWords(group.session),
      facilitators: (facilitators.get(group.id) ?? []).join(", "),
      placed: placedOf(group.id),
      cells,
    };
  });

  // ── By person ──────────────────────────────────────────────────────────────
  const order = new Map(groups.map((group, index) => [group.id, index]));
  const people = shown
    .filter((place) => place.groupId !== null && live.has(place.groupId))
    .map((place) => {
      const data = accounts.get(place.uid);
      const name = nameForViewer(viewer, accountNamesOf(data ?? {}), "NAISI member");
      let came = 0;
      let of = 0;
      let inPerson = 0;
      const weeks = personColumnsOf(columns).map((column): SessionsPersonWeek => {
        const weekNumber = column.weeks[0];
        const line = lineOf(place, weekNumber);
        if (countsInFigures(line.kind)) {
          of += 1;
          if (line.kind === "in-room" || line.kind === "online") came += 1;
          if (line.kind === "in-room") inPerson += 1;
        }
        const group = line.groupId ? live.get(line.groupId) : undefined;
        const session = group ? sessions.get(group.id)?.get(weekNumber) : undefined;
        const href = group && line.sessionKey ? registerHref(base, group.id, line.sessionKey) : null;
        const [facts, tone] = personWeekFactsOf(line, session, group, clock);
        return { word: personWeekWords(facts), tone, href };
      });
      const swap = thisWeek !== null && lineOf(place, thisWeek).how === "visiting";
      return {
        row: {
          uid: place.uid,
          name,
          groupId: place.groupId as string,
          group: groupShortWords(live.get(place.groupId as string)?.name ?? ""),
          weeks,
          soFar: soFarWords(came, of),
          inPerson,
          swap,
        },
        surname: surnameOf(data, name),
      };
    })
    .sort(
      (a, b) =>
        Number(b.row.swap) - Number(a.row.swap) ||
        a.surname.localeCompare(b.surname, "en-GB", { sensitivity: "base" }) ||
        a.row.name.localeCompare(b.row.name, "en-GB", { sensitivity: "base" }) ||
        (order.get(a.row.groupId) ?? 0) - (order.get(b.row.groupId) ?? 0) ||
        a.row.uid.localeCompare(b.row.uid),
    )
    .map((each) => each.row);

  return {
    columns,
    groups: groupRows,
    people,
    groupChoices: groups.map((group) => ({ id: group.id, name: group.name })),
    projectWeeks,
    thisWeek,
  };
}

/** A person's one word for a week, from their line and the session it is on. */
function personWeekFactsOf(
  line: WeekLine,
  session: ResolvedSession | undefined,
  group: CourseGroupDoc | undefined,
  clock: Clock,
): [PersonWeekFacts, SessionsTone] {
  switch (line.kind) {
    case "in-room":
      return [{ state: "here" }, null];
    case "online":
      return [{ state: "online" }, "online"];
    case "missed":
      return [{ state: "not-here" }, "missed"];
    case "not-held":
      return [{ state: "not-held" }, "quiet"];
    case "before-joined":
      return [{ state: "joined-later" }, "quiet"];
    case "no-session":
      return [{ state: "no-session" }, "quiet"];
    case "waiting":
      break;
  }
  // The register is not finished, or nobody has opened it: nothing counts yet.
  const { startsAt, endsAt } = session ? sessionInstants(session) : { startsAt: null, endsAt: null };
  const ended = endsAt !== null && endsAt.getTime() <= clock.now.getTime();
  // A session that passed while its group was archived did not happen for anybody, as its cell says.
  if (session && group && ended && !registerOwed(group, startsAt)) return [{ state: "not-held" }, "quiet"];
  if (line.status === "excused") return [{ state: "not-coming" }, "warn"];
  if (!session) return [{ state: "to-come" }, null];
  if (ended) return [{ state: "not-finished" }, "warn"];
  const when = startsAt === null ? null : soonOf(session, clock);
  if (when === null) return [{ state: "to-come" }, null];
  if (line.how === "visiting" && group) return [{ state: "visiting", groupName: group.name, dateKey: session.dateKey }, "away"];
  if (when === "day") return [{ state: "day", dateKey: session.dateKey }, null];
  return [{ state: when }, when === "tomorrow" ? null : "live"];
}
