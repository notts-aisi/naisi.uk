import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { isPerCourseReading } from "@/lib/applications/intakes/normalise";
import { isId } from "@/lib/applications/normalise";
import { loadTermForHub } from "@/lib/applications/repo";
import { weeklySlotWords } from "@/lib/courses/facilitatingEmail";
import { loadFeedbackBatch, type FeedbackBatchModel } from "@/lib/courses/feedback/send";
import { boxesReaderForStaff } from "@/lib/courses/fillInBoxes/access";
import { resolveGroupCalendar, resolveWeekDocs, type GroupCalendar, type ResolvedWeekEntry } from "@/lib/courses/groupResolve";
import { resolveSessions, sessionInstants, type ResolvedSession } from "@/lib/courses/sessions";
import { readsGroupIdFor } from "@/lib/courses/weekCopy";
import { sessionSourceFor } from "@/lib/courses/weekWork/readers";
import { weekDueOf } from "@/lib/courses/weekWork/sessionDue";
import { liveGroupsOf, ownerFactsFromSeat, reviewerFactsOf, writtenReviewRole, type ReviewerFacts } from "@/lib/courses/writtenAnswers/access";
import { asksFactsOf, readAsks } from "@/lib/courses/askAgain/model";
import type { SessionUser } from "@/lib/firebase/session";
import { exerciseResponseId } from "@/lib/firestore/courseExercises";
import type { CourseEnrolmentDoc } from "@/lib/firestore/courseEnrolments";
import type { CourseGroupDoc } from "@/lib/firestore/courseGroups";
import { weekDocId, type CourseRunDoc } from "@/lib/firestore/courses";
import { COURSE_WEEK_WORK_COLLECTION } from "@/lib/firestore/courseWeekWork";
import {
  GRID_SHOWS,
  NO_GROUP,
  firstToRead,
  gridHref,
  groupCellWords,
  readGridFilter,
  readingListWeekOf,
  sentCount,
  showKeeps,
  waitingSince,
  stillBeingWrittenOf,
  type GridFilter,
  type GridShow,
  type ToReadPerson,
} from "./grid";
import {
  NOTHING_TO_READ_YET,
  TO_READ,
  askedAgainWords,
  feedbackWaitingWords,
  groupRowNoteWords,
  headReadWords,
  headToReadWords,
  homeWeekLineWords,
  sendFeedbackEmailsWords,
  stillBeingWrittenWords,
} from "./gridWords";
import { accountsToName, openCoursework, peopleOf, programmePathOf, readRunSeats, type Gate } from "./load";
import { courseworkWeekOf, type CourseworkPerson, type CourseworkViewer } from "./model";
import { pieceFactsOf, weekPiecesOf, type FactsOfPiece } from "./pieceFacts";
import { isHandedInKind, readingOf, weekCellOf, weekCountsOf, type WeekWord } from "./pieceState";
import { KEY_LINES, READING_STATE_LABEL, keyLineWords, weekWordLabel } from "./pieceStateWords";
import { pieceMarksOf, readMarksOf } from "./readMarks";
import { columnsOf, namesOf } from "./reads";
import { ALL_GROUPS, EVERYBODY, FACILITATING, NOBODY_HERE, cellLabelWords, NOT_IN_A_GROUP_YET, NOT_TOLD_YET, NO_BLOCK_WEEKS, nextWeekWords, nobodyHoldsWords, previousWeekWords, weekColumnWords } from "./words";

/**
 * AN INTAKE'S COURSEWORK GRID, READ ON THE SERVER, for the Coursework tab of
 * an intake of a per-course term and for its Home's "Work to read". A course
 * of a combined form keeps its own tab (`./tabLoad.ts`) exactly as it was.
 *
 * THE GATE is the tab's own, asked first and unchanged (`openCoursework`,
 * through `loadHubProgrammeRun`): an admin or the course's lead. Nobody else
 * reaches anything here; a facilitator, a reviewer and the lead of another
 * course are answered as the tab answers them today.
 *
 * WHAT IS READ, after it: who holds a place (the gate's own); the run's live
 * groups and its seats; its weeks and each group's own copies; every answer
 * row on the run (one equality on the run), handed only to `pieceFactsOf`,
 * which keeps times and facts and no words; every week record on the run
 * (one equality on the run), handed only to `readMarksOf` for the team's
 * marks; the names of everybody listed (the names rule for the reader, who
 * is staff of the intake: everybody placed is named, somebody asked to
 * accept a group among them); and, for the feedback emails beside the head,
 * the batch the Overview has always read (`loadFeedbackBatch`). Nothing is
 * written, and nothing marks anything read.
 *
 * WHAT A CELL SAYS is the week's one word from `weekCellOf`, over facts from
 * `pieceFactsOf`, for the copy of the week the person read and the session
 * they were due at: nothing about a piece's state is decided here. The
 * team's marks are handed only for a person whose work this reader may act
 * on (`writtenReviewRole` over `ownerFactsFromSeat`, the gate every reading
 * page asks): never the reader's own row. Such a row is drawn with what its
 * owner handed in and never with a mark, its cells open nothing, and the
 * counts at the top leave it out. The page is handed names, words and
 * addresses, never anything a person wrote (`tests/course-hub-coursework-intake.test.mjs`,
 * section 10, holds the fields).
 *
 * THE READING LIST'S WEEK is the newest week that asks for something to be
 * handed in and whose last session, across every live group's own calendar,
 * has ended. Its counts are the head; a later such week that has begun is
 * "still being written". A week joins the list only by the clock: anything
 * sent can be opened earlier from its cell. A week of reflections or readings
 * alone never joins it, so the head never says "0 of 0 read". With no group
 * holding a dated session nothing joins it: the head says "Nothing to read
 * yet." and every cell still opens.
 *
 * ASKS FOR A PIECE AGAIN are handed to `pieceFactsOf` beside the marks, for
 * the same people (`readWorkWorld`), so a cell says Asked again or New
 * version in, and a piece asked for again and read since is the version that
 * was read, as the routes hold it.
 */

export type GridQuery = { group?: unknown; show?: unknown; week?: unknown };

/** One person's week, as its cell draws it. */
export type GridCell = {
  weekNumber: number;
  /** The week's one word; null for a week that asks nothing, or one not begun for them with nothing in. */
  word: WeekWord | null;
  label: string | null;
  /** What the cell's link says to a screen reader: "Wren Talbot, week 2: Late". */
  aria: string | null;
  /** The reading view at this person and week; null where this reader reads nothing of theirs. */
  href: string | null;
};

export type GridRow = {
  uid: string;
  name: string;
  /** Their page: the People tab's for somebody holding a place, else their coursework page. */
  href: string;
  /** "Facilitator", and to an admin "Not told yet". */
  marks: string[];
  cells: GridCell[];
};

export type GridSection = {
  /** A group's id, or `NO_GROUP`. */
  key: string;
  title: string;
  /** "Wednesdays at 7pm", or null. */
  when: string | null;
  /** Drawn open: something to read in the reading list's week, or a filter or a group chosen. */
  open: boolean;
  /** The group's row, a week a column, counting its participants without the facilitator; null for an empty cell. */
  counts: Array<string | null>;
  rows: GridRow[];
};

export type GridHead =
  | { weekNumber: null; line: string }
  | { weekNumber: number; line: string; toRead: string | null; read: number; of: number; startHref: string | null };

export type GridFeedback = {
  /** "5 people have feedback waiting that they haven’t been told about.", or the batch's own line with nobody waiting. */
  line: string;
  /** An admin's: the button's words, and the list, the test and the send it opens. */
  send: { label: string; model: FeedbackBatchModel; runId: string } | null;
  /** The lead's: "An admin sends these emails." */
  leadLine: string | null;
};

export type GridView = {
  roundId: string;
  programmeId: string;
  viewer: CourseworkViewer;
  columns: Array<{ weekNumber: number; label: string; title: string }>;
  head: GridHead;
  stillWriting: string | null;
  feedback: GridFeedback | null;
  shows: Array<{ show: GridShow; label: string; count: number; href: string; on: boolean }>;
  groupLinks: Array<{ key: string; label: string; href: string; on: boolean }>;
  sections: GridSection[];
  /** At phone width, the one week drawn, and the way to the weeks either side. */
  week: { weekNumber: number; label: string; previous: { label: string; href: string } | null; next: { label: string; href: string } | null } | null;
  note: string | null;
  key: string[];
  /** Every row's name by account, whatever the filter: the admins' panels under the grid name people by it. */
  names: Record<string, string>;
  /** Said in place of the grid: nobody holds a place, no week is written as blocks, or nobody matches the filter. */
  empty: string | null;
};

export type GridOutcome = Exclude<Gate, { status: "ok" }> | { status: "ok"; view: GridView };

type Raw = Record<string, unknown>;

/** One person, as the grid reads them: the tab's own person, and whether this reader reads their work. */
type Person = CourseworkPerson & { mayRead: boolean };

/** Everything the tab and Home's card are worked out from, read once. */
type GridWorld = {
  runId: string;
  base: string;
  programmePath: string;
  people: Person[];
  groups: CourseGroupDoc[];
  columns: Array<{ weekNumber: number; title: string }>;
  /** Each person's week's facts, by uid then week number; absent for a week that asks nothing of them. */
  facts: Map<string, Map<number, FactsOfPiece[]>>;
  /** Each person's week's one word, by uid then week number. */
  words: Map<string, Map<number, WeekWord | null>>;
  /** The newest week each person has reached on their group's calendar. */
  reached: Map<string, number>;
  readingWeek: number | null;
  stillWriting: { weekNumber: number; day: string | null } | null;
};

const WEEKDAY = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "long" });

/** The start or, with one, the end of a session; null with no date. */
function endOf(session: ResolvedSession): Date | null {
  const { startsAt, endsAt } = sessionInstants(session);
  return endsAt ?? startsAt;
}

/** One person whose weeks are read: the copy of each week they worked in, and whether this reader acts on their work. */
export type WorkPerson = Pick<CourseworkPerson, "uid" | "readsGroupId" | "readsCopies"> & { mayRead: boolean };

/** A week as the run or a group's copy holds it. */
export type WorkWeek = ResolvedWeekEntry["week"];

/** Everybody's weeks, read once: what the grid and the reading view of a person's week are both worked out from. */
export type WorkWorld = {
  columns: Array<{ weekNumber: number; title: string }>;
  /** Each person's week's facts, by uid then week number; absent for a week that asks nothing of them. */
  facts: Map<string, Map<number, FactsOfPiece[]>>;
  /** Each person's week's one word, by uid then week number. */
  words: Map<string, Map<number, WeekWord | null>>;
  /** The newest week each person has reached on their group's calendar. */
  reached: Map<string, number>;
  /** The run's own week, or a group's copy of it; null for none. */
  weekOf: (groupId: string | null, weekNumber: number) => WorkWeek | null;
  /** A person's answer row of one piece, as stored, or null. */
  rowOf: (uid: string, weekNumber: number, pieceId: string) => Raw | null;
  /** A person's week record, as stored, or null. */
  recordOf: (uid: string, weekNumber: number) => Raw | null;
  sessionsOf: (group: CourseGroupDoc) => readonly ResolvedSession[];
  calendarOf: (groupId: string | null) => GroupCalendar;
};

/**
 * EVERYBODY'S WEEKS ON THE RUN, for the people a page lists: the run's weeks
 * and each live group's copies (and any copy a moved person read), every
 * answer row on the run (one equality on the run), handed only to
 * `pieceFactsOf`, and every week record on the run (one equality on the run),
 * handed only to `readMarksOf` and the asks' own reader. The team's marks and
 * the asks are handed only for a person whose work this reader acts on
 * (`mayRead`): never their own. `boxesRead` says, person by person, whether
 * the reader may read their fill-in boxes; by default an admin's or a lead's
 * answer (`boxesReaderForStaff`). The Coursework grid and the reading view of
 * a person's week both read it here, so the two never disagree.
 */
export async function readWorkWorld(
  db: Firestore,
  input: {
    run: CourseRunDoc;
    groups: readonly CourseGroupDoc[];
    seats: ReadonlyMap<string, CourseEnrolmentDoc>;
    reviewer: ReviewerFacts;
    people: readonly WorkPerson[];
    now: Date;
    boxesRead?: (uid: string) => boolean;
  },
): Promise<WorkWorld> {
  const { run, groups, seats, reviewer, people, now } = input;
  const [runEntries, responses, records] = await Promise.all([
    resolveWeekDocs(db, run.id, null),
    // Every answer row on the run: handed to `pieceFactsOf` alone, which keeps no words.
    db.collection("courseExerciseResponses").where("runId", "==", run.id).get(),
    // Every week record on the run: handed to `readMarksOf` and the asks' reader alone.
    db.collection(COURSE_WEEK_WORK_COLLECTION).where("runId", "==", run.id).get(),
  ]);

  // The weeks: the run's own, each live group's copies over them, and any group no longer meeting that somebody read a week on.
  const weekMap = (entries: readonly ResolvedWeekEntry[]) => new Map(entries.map((entry) => [entry.week.weekNumber, entry.week] as const));
  const runWeeks = weekMap(runEntries);
  const columns = columnsOf(run, new Map(runEntries.map((entry) => [entry.week.weekNumber, courseworkWeekOf(entry.week)] as const)));
  const copyGroups = [...new Set([...groups.map((group) => group.id), ...people.flatMap((person) => (person.readsCopies ?? []).map((entry) => entry.groupId))])];
  const groupWeeks = new Map(
    await Promise.all(copyGroups.map(async (id) => [id, weekMap(await resolveWeekDocs(db, run.id, id, { runWeeks: runEntries }))] as const)),
  );
  const weekOf = (groupId: string | null, weekNumber: number) => (groupId ? groupWeeks.get(groupId)?.get(weekNumber) : runWeeks.get(weekNumber)) ?? null;

  // Sessions and calendars, once a group, on one clock.
  const sessions = new Map<string, readonly ResolvedSession[]>();
  const sessionsOf = (group: CourseGroupDoc) => {
    let found = sessions.get(group.id);
    if (!found) {
      found = resolveSessions(run, group);
      sessions.set(group.id, found);
    }
    return found;
  };
  const calendars = new Map<string | null, GroupCalendar>();
  const calendarOf = (groupId: string | null) => {
    let found = calendars.get(groupId);
    if (!found) {
      found = resolveGroupCalendar(run, groupId ? (groups.find((group) => group.id === groupId) ?? null) : null, now);
      calendars.set(groupId, found);
    }
    return found;
  };

  const rows = new Map(responses.docs.map((doc) => [doc.id, (doc.data() ?? {}) as Raw] as const));
  const stored = new Map<string, Raw>();
  for (const doc of records.docs) {
    const data = (doc.data() ?? {}) as Raw;
    // A record is the person's only when it says so.
    if (data.runId !== run.id || typeof data.uid !== "string" || typeof data.weekId !== "string") continue;
    stored.set(`${data.uid} ${data.weekId}`, data);
  }
  const staffBoxes = boxesReaderForStaff(reviewer) !== null;
  const boxesRead = input.boxesRead ?? (() => staffBoxes);

  const facts = new Map<string, Map<number, FactsOfPiece[]>>();
  const words = new Map<string, Map<number, WeekWord | null>>();
  const reached = new Map<string, number>();
  for (const person of people) {
    const source = sessionSourceFor(run, groups, person.uid, seats.get(person.uid) ?? null, sessionsOf);
    const own = new Map<number, FactsOfPiece[]>();
    const said = new Map<number, WeekWord | null>();
    for (const { weekNumber } of columns) {
      const week = weekOf(readsGroupIdFor(person, weekNumber), weekNumber);
      const pieces = week ? weekPiecesOf(week) : [];
      if (pieces.length === 0) {
        said.set(weekNumber, null);
        continue;
      }
      const weekId = weekDocId(weekNumber);
      const record = person.mayRead ? (stored.get(`${person.uid} ${weekId}`) ?? null) : null;
      const ofWeek = pieceFactsOf({
        pieces,
        rows: new Map(pieces.map((piece) => [piece.id, rows.get(exerciseResponseId(run.id, person.uid, weekId, piece.id)) ?? null] as const)),
        owner: { runId: run.id, uid: person.uid },
        dueAt: weekDueOf(source, weekNumber).at,
        now,
        // The team's marks and the asks only for somebody whose work this reader acts on: never their own.
        marks: record ? pieceMarksOf(readMarksOf(record)) : null,
        asks: record ? asksFactsOf(readAsks(record)) : null,
        boxesRead: person.mayRead && boxesRead(person.uid),
      });
      own.set(weekNumber, ofWeek);
      said.set(weekNumber, weekCellOf(ofWeek));
    }
    facts.set(person.uid, own);
    words.set(person.uid, said);
    reached.set(person.uid, calendarOf(person.readsGroupId).currentWeek?.anchorWeekNumber ?? 0);
  }
  return {
    columns,
    facts,
    words,
    reached,
    weekOf,
    rowOf: (uid, weekNumber, pieceId) => rows.get(exerciseResponseId(run.id, uid, weekDocId(weekNumber), pieceId)) ?? null,
    recordOf: (uid, weekNumber) => stored.get(`${uid} ${weekDocId(weekNumber)}`) ?? null,
    sessionsOf,
    calendarOf,
  };
}

async function readGrid(db: Firestore, actor: SessionUser, gate: Extract<Gate, { status: "ok" }>, now: Date): Promise<GridWorld> {
  const { view, run, viewer, holders } = gate;
  const [groups, { seats }, reviewer] = await Promise.all([liveGroupsOf(db, run.id), readRunSeats(db, run.id), reviewerFactsOf(db, actor, run.id)]);
  const names = await namesOf(db, accountsToName(groups, holders, seats), actor);
  const shown = peopleOf({ viewer, groups, holders, seats, names });
  const people: Person[] = shown.map((person) => {
    const owner = ownerFactsFromSeat(person.uid, seats.get(person.uid) ?? null, groups, reviewer);
    return { ...person, mayRead: owner !== null && writtenReviewRole(actor, reviewer, owner, groups).mayReview };
  });
  const { columns, facts, words, reached, sessionsOf, calendarOf } = await readWorkWorld(db, { run, groups, seats, reviewer, people, now });

  // The reading list's week, from every live group's own sessions; the next week to join it, from their calendars.
  // A week that asks for nothing to be handed in (reflections or readings alone) is never on the list: nothing in it is ever sent.
  const handsIn = (weekNumber: number) => [...facts.values()].some((weeks) => (weeks.get(weekNumber) ?? []).some((piece) => isHandedInKind(piece.kind)));
  const weekNumbers = columns.map((column) => column.weekNumber).filter(handsIn);
  const lastEnd = (weekNumber: number): Date | null => {
    let last: Date | null = null;
    for (const group of groups) {
      for (const session of sessionsOf(group)) {
        if (session.weekNumber !== weekNumber) continue;
        const ends = endOf(session);
        if (ends && (!last || ends.getTime() > last.getTime())) last = ends;
      }
    }
    return last;
  };
  const readingWeek = readingListWeekOf(weekNumbers, lastEnd, now);
  const begun = (weekNumber: number) =>
    (groups.length > 0 ? groups.map((group) => group.id) : [null]).some((id) => (calendarOf(id).currentWeek?.anchorWeekNumber ?? 0) >= weekNumber);
  const next = stillBeingWrittenOf(weekNumbers, readingWeek, begun);
  const nextEnds = next === null ? null : lastEnd(next);
  const programmePath = programmePathOf(view);
  return {
    runId: run.id,
    base: `${programmePath}/coursework`,
    programmePath,
    people,
    groups,
    columns,
    facts,
    words,
    reached,
    readingWeek,
    stillWriting: next === null ? null : { weekNumber: next, day: nextEnds ? WEEKDAY.format(nextEnds) : null },
  };
}

/** The reading list's week as the people this reader reads say it: each one's word, and who to open first. */
function readingOfWorld(world: GridWorld): { counts: ReturnType<typeof weekCountsOf>; startUid: string | null } | null {
  const weekNumber = world.readingWeek;
  if (weekNumber === null) return null;
  const readable = world.people.filter((person) => person.mayRead);
  const counts = weekCountsOf(readable.map((person) => world.words.get(person.uid)?.get(weekNumber) ?? null));
  const toRead: ToReadPerson[] = [];
  for (const person of readable) {
    const word = world.words.get(person.uid)?.get(weekNumber) ?? null;
    if (word === null || readingOf(word) !== "to-read") continue;
    // How long it has waited: the oldest version of the pieces handed in that are still to read.
    toRead.push({ uid: person.uid, name: person.name, newVersion: word === "new-version", since: waitingSince(world.facts.get(person.uid)?.get(weekNumber) ?? []) });
  }
  return { counts, startUid: firstToRead(toRead) };
}

/** The reading view at one person and one week. */
function readingHref(base: string, uid: string, weekNumber: number): string {
  return `${base}/${encodeURIComponent(uid)}?week=${weekNumber}`;
}

/** THE TAB OF AN INTAKE, for its lead and admins (see the module comment). */
export async function loadCourseworkGrid(
  db: Firestore,
  actor: SessionUser,
  gate: Extract<Gate, { status: "ok" }>,
  query: GridQuery,
  now: Date = new Date(),
): Promise<GridView> {
  const { view, viewer, run } = gate;
  const [world, batch] = await Promise.all([readGrid(db, actor, gate, now), loadFeedbackBatch(db, actor, run.id, viewer, now)]);
  const { base, columns, people, readingWeek } = world;
  const groupIds = world.groups.map((group) => group.id);
  const filter: GridFilter = readGridFilter(query, groupIds);
  const asked = typeof query.week === "string" && /^\d{1,3}$/.test(query.week) ? Number(query.week) : null;
  const weekAsked = asked !== null && columns.some((column) => column.weekNumber === asked) ? asked : null;

  // ---- The head: the reading list's week -----------------------------------
  const reading = readingOfWorld(world);
  let head: GridHead = { weekNumber: null, line: NOTHING_TO_READ_YET };
  if (reading && readingWeek !== null) {
    const { byWord, read, of, toRead } = reading.counts;
    const parts = [headToReadWords({ toRead, sent: byWord.sent, late: byWord.late, changed: byWord.changed, newVersion: byWord["new-version"] }), askedAgainWords(byWord["asked-again"])].filter(
      (part): part is string => part !== null,
    );
    head = {
      weekNumber: readingWeek,
      line: headReadWords(readingWeek, read, of),
      toRead: parts.length > 0 ? parts.join(" ") : null,
      read,
      of,
      startHref: reading.startUid ? readingHref(base, reading.startUid, readingWeek) : null,
    };
  }
  let stillWriting: string | null = null;
  if (world.stillWriting && world.stillWriting.day) {
    const weekNumber = world.stillWriting.weekNumber;
    const readable = people.filter((person) => person.mayRead).map((person) => world.words.get(person.uid)?.get(weekNumber) ?? null);
    stillWriting = stillBeingWrittenWords(weekNumber, sentCount(readable), readable.filter((word) => word !== null).length, world.stillWriting.day);
  }

  // ---- The feedback emails: today's batch, its send an admin's ---------------
  let feedback: GridFeedback | null = null;
  if (batch?.show) {
    feedback = {
      line: batch.people > 0 ? feedbackWaitingWords(batch.people) : batch.line,
      send: batch.mayPress && batch.people > 0 ? { label: sendFeedbackEmailsWords(batch.people), model: batch, runId: run.id } : null,
      leadLine: batch.leadLine,
    };
  }

  // ---- Rows, by group ----------------------------------------------------------
  const wordOnList = (person: Person) => (person.mayRead && readingWeek !== null ? (world.words.get(person.uid)?.get(readingWeek) ?? null) : null);
  const rowOf = (person: Person): GridRow => ({
    uid: person.uid,
    name: person.name,
    href: gate.holders.some((holder) => holder.uid === person.uid)
      ? `${world.programmePath}/people/${encodeURIComponent(person.uid)}`
      : `${base}/${encodeURIComponent(person.uid)}`,
    marks: [...(person.facilitating ? [FACILITATING] : []), ...(person.notToldYet ? [NOT_TOLD_YET] : [])],
    cells: columns.map(({ weekNumber }) => {
      const said = world.words.get(person.uid)?.get(weekNumber) ?? null;
      // A week not begun for them with nothing in is an empty cell.
      const word = said === "not-started" && (world.reached.get(person.uid) ?? 0) < weekNumber ? null : said;
      const label = word ? weekWordLabel(word) : null;
      return {
        weekNumber,
        word,
        label,
        aria: label ? cellLabelWords(person.name, weekNumber, [...(person.facilitating ? [FACILITATING] : []), label]) : null,
        href: word && person.mayRead ? readingHref(base, person.uid, weekNumber) : null,
      };
    }),
  });
  const byName = (a: Person, b: Person) => a.name.localeCompare(b.name, "en-GB", { sensitivity: "base" }) || a.uid.localeCompare(b.uid);
  const chosen = (key: string) => filter.group === "all" || filter.group === key;
  const known = new Set(groupIds);
  const allSections = [
    ...world.groups.map((group) => ({
      key: group.id,
      title: group.name.trim() || "Untitled group",
      when: weeklySlotWords(group.session),
      people: people.filter((person) => person.groupId === group.id).sort((a, b) => Number(b.facilitating) - Number(a.facilitating) || byName(a, b)),
    })),
    { key: NO_GROUP, title: NOT_IN_A_GROUP_YET, when: null, people: people.filter((person) => person.groupId === null || !known.has(person.groupId)).sort(byName) },
  ];
  const inGroup = allSections.filter((section) => chosen(section.key)).flatMap((section) => section.people);
  const sections: GridSection[] = allSections
    .filter((section) => chosen(section.key))
    .map((section) => {
      const kept = section.people.filter((person) => showKeeps(filter.show, wordOnList(person)));
      const participants = section.people.filter((person) => !person.facilitating && person.mayRead);
      return {
        key: section.key,
        title: section.title,
        when: section.when,
        open:
          filter.show !== "everybody" ||
          filter.group !== "all" ||
          section.people.some((person) => {
            const word = wordOnList(person);
            return word !== null && readingOf(word) === "to-read";
          }),
        counts: columns.map(({ weekNumber }) =>
          groupCellWords(
            participants.map((person) => world.words.get(person.uid)?.get(weekNumber) ?? null),
            { onTheList: readingWeek !== null && weekNumber <= readingWeek, begun: participants.some((person) => (world.reached.get(person.uid) ?? 0) >= weekNumber) },
          ),
        ),
        rows: kept.map(rowOf),
      };
    })
    .filter((section) => section.rows.length > 0);

  // ---- The filters, each with its count of the chosen group's people --------------
  const LABELS: Record<GridShow, string> = {
    everybody: EVERYBODY,
    "to-read": TO_READ,
    late: READING_STATE_LABEL.late,
    changed: READING_STATE_LABEL.changed,
    "asked-again": READING_STATE_LABEL["asked-again"],
  };
  const shows = GRID_SHOWS.map((show) => ({
    show,
    label: LABELS[show],
    count: inGroup.filter((person) => showKeeps(show, wordOnList(person))).length,
    href: gridHref(base, { ...filter, show }, weekAsked),
    on: filter.show === show,
  }));
  const groupLinks = [
    { key: "all", label: ALL_GROUPS },
    ...world.groups.map((group) => ({ key: group.id, label: group.name.trim() || "Untitled group" })),
    ...(allSections.at(-1)?.people.length ? [{ key: NO_GROUP, label: NOT_IN_A_GROUP_YET }] : []),
  ].map((link) => ({ ...link, href: gridHref(base, { ...filter, group: link.key }, weekAsked), on: filter.group === link.key }));

  // ---- At phone width, one week at a time --------------------------------------
  const phoneWeek = weekAsked ?? readingWeek ?? world.stillWriting?.weekNumber ?? columns[0]?.weekNumber ?? null;
  const at = columns.findIndex((column) => column.weekNumber === phoneWeek);
  const step = (index: number, words: (n: number) => string) =>
    index >= 0 && index < columns.length ? { label: words(columns[index].weekNumber), href: gridHref(base, filter, columns[index].weekNumber) } : null;

  const nobody = people.length === 0;
  return {
    roundId: view.roundId,
    programmeId: view.programmeId,
    viewer,
    columns: columns.map((column) => ({ weekNumber: column.weekNumber, label: weekColumnWords(column.weekNumber), title: column.title })),
    head,
    stillWriting,
    feedback,
    shows,
    groupLinks,
    sections,
    week: phoneWeek === null || at < 0 ? null : { weekNumber: phoneWeek, label: weekColumnWords(phoneWeek), previous: step(at - 1, previousWeekWords), next: step(at + 1, nextWeekWords) },
    note: sections.some((section) => section.key !== NO_GROUP) ? groupRowNoteWords(people.filter((person) => person.mayRead).length) : null,
    key: KEY_LINES.map(keyLineWords),
    names: Object.fromEntries(people.map((person) => [person.uid, person.name] as const)),
    empty: nobody ? nobodyHoldsWords(view.programmeName) : columns.length === 0 ? NO_BLOCK_WEEKS : sections.length === 0 ? NOBODY_HERE : null,
  };
}

/** Home's "Work to read", once a week is on the reading list. */
export type WorkToRead = {
  toRead: number;
  late: number;
  changed: number;
  /** "Week 3’s work. 12 of 20 already read." */
  line: string;
  startHref: string | null;
};

/**
 * HOME'S "WORK TO READ" for an intake (`loadIntakeHome`): the tab's own gate
 * asked again, the grid read, and the head's counts handed back; null on a
 * course of a combined form, for a reader the gate refuses, and before any
 * week is on the reading list.
 */
export async function loadWorkToRead(db: Firestore, actor: SessionUser, termId: string, intakeId: string, now: Date = new Date()): Promise<WorkToRead | null> {
  const gate = await openCoursework(db, actor, termId, intakeId);
  if (gate.status !== "ok" || !gate.perCourse) return null;
  const world = await readGrid(db, actor, gate, now);
  const reading = readingOfWorld(world);
  if (!reading || world.readingWeek === null) return null;
  const { byWord, read, of, toRead } = reading.counts;
  return {
    toRead,
    late: byWord.late,
    changed: byWord.changed,
    line: homeWeekLineWords(world.readingWeek, read, of),
    startHref: reading.startUid ? readingHref(world.base, reading.startUid, world.readingWeek) : null,
  };
}

/**
 * WHETHER A TERM IS ONE OF PER-COURSE INTAKES, for the Coursework tab to
 * choose the grid or the combined form's table. Says nothing to anybody: both
 * ask the tab's one gate first, and answer every refusal the same.
 */
export async function isIntakeTerm(db: Firestore, roundId: string): Promise<boolean> {
  if (!isId(roundId)) return false;
  const form = await loadTermForHub(db, roundId);
  return form !== null && isPerCourseReading(form);
}
