import type { LeadNames } from "@/lib/courses/leadNames";
import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { readJobSwitches } from "@/lib/courses/groupChange/facts";
import { resolveWeekDoc } from "@/lib/courses/groupResolve";
import { firstNameOfUser } from "@/lib/courses/programmeLead";
import { coveredWeeks } from "@/lib/courses/sessionChange/model";
import { resolveSessions, sessionInstants, type ResolvedSession } from "@/lib/courses/sessions";
import { allBlocks, isBlockWeek, type WeekBlock } from "@/lib/courses/weekBlocks/model";
import type { TaskNeeds } from "@/lib/courses/weekBlocks/progress";
import { weekTaskNeeds } from "@/lib/courses/weekBlocks/thisWeekRows";
import type { WordRule } from "@/lib/courses/weekBlocks/wordRule";
import { WEEK_REMINDER_DAYS, nothingLeftButSlips, weekEmailSendAt, weekLeft, type WeekLeft } from "@/lib/courses/weekEmails/model";
import { weekDone, weekWritingNeeds, workIsClosed, type WeekDue } from "@/lib/courses/weekWork/model";
import { waitingOf, type WaitingPart } from "@/lib/courses/weekWork/waiting";
import { waitingCountWords } from "@/lib/courses/weekWork/waitingWords";
import { loadPeopleWeekFacts, loadRunWeekStates, readWeekRows, type RunWeekStates } from "@/lib/courses/weekWork/readers";
import { wordRuleOfRun } from "@/lib/courses/wordRuleOfRun";
import { facilitatingOnRunOf, liveGroupsOf } from "@/lib/courses/writtenAnswers/access";
import { resolveNoticeAudience } from "@/lib/email/courseFacilitatorEmails";
import { weekDocId, type CourseRunDoc } from "@/lib/firestore/courses";
import type { CourseGroupDoc } from "@/lib/firestore/courseGroups";
import type { CourseEnrolmentDoc } from "@/lib/firestore/courseEnrolments";
import {
  HAND_REMINDERS_COLLECTION,
  HAND_REMINDER_KIND,
  handReminderId,
  normalizeHandReminder,
} from "@/lib/firestore/courseHandReminders";
import { SCHEDULER_MARKERS_COLLECTION, weekReminderMarker } from "@/lib/firestore/schedulerMarkers";
import {
  NOTHING_DONE,
  latestReminder,
  notRemindedBecause,
  personWeekStateOf,
  remindedRecently,
  weekPiecesOf,
  type LastReminded,
  type PersonFacts,
  type WeekPiece,
} from "./model";
import {
  automaticRemindersWords,
  doneMeansWords,
  lateDetail,
  lateLineWords,
  ownWeekLine,
  pieceCellWords,
  pieceLabel,
  facilitatorRowName,
  type AutomaticReminders,
} from "./words";
import type { GroupWeekWorkView, OwnWeekRow, WorkRow } from "./view";
import { weekShutToParticipant } from "@/lib/courses/weekOpensRead";

/**
 * THE READS BEHIND A WEEK'S CARD ON A GROUP'S PAGE, AND BEHIND REMIND, on
 * the server, each after its caller's own gate (the group's page, or the
 * Remind route). `./model.ts` decides; this file reads what it decides from:
 *
 *  - THE WEEK: the group's own copy or the run's (`resolveWeekDoc`), written
 *    as blocks and published, or nothing to say.
 *  - WHERE EVERY PERSON'S WEEK STANDS: the run's stored weeks and places
 *    (`loadRunWeekStates`, two equalities on the run), and what each person
 *    asked about did of the week (`loadPeopleWeekFacts`: equalities on the
 *    run and the week, as counts and times, never a word).
 *  - LAST REMINDED: the automatic reminders' markers (`schedulerMarkers`,
 *    by id) and the record of a reminder by hand (`courseNudges`, by id).
 *  - WHO REMIND REACHES: the notice audience of the group
 *    (`resolveNoticeAudience`: the group's told places, at their addresses,
 *    unsuppressed), held to `notRemindedBecause`.
 *
 * No new query: every read is by id or by equalities a declared index or a
 * single field already serves, and the rest is worked out here.
 */

/** This lane's voice in the shared audience derivation: Remind about a week, to one group. */
const LANE = {
  logTag: "courses remind",
  overCapAdvice: "remind people one at a time",
} as const;

/** One week of one group, read for the people asked about. */
export type GroupWeekRead = {
  weekNumber: number;
  weekId: string;
  blocks: WeekBlock[];
  tasks: TaskNeeds[];
  asks: TaskNeeds;
  pieces: WeekPiece[];
  states: RunWeekStates;
  /** The programme has closed: nothing changes in its weeks. */
  closed: boolean;
  /** Every session the group holds, in order. */
  sessions: ResolvedSession[];
  /** The week's own first session, or null when the plan does not date it. */
  session: ResolvedSession | null;
  /** When it starts, or null. */
  sessionAt: Date | null;
  facts: Map<string, PersonFacts>;
  /**
   * Everybody who facilitates a live group of the run, this one included
   * (`facilitatingOnRunOf`, which the readers of a group's week ask too).
   * Their own work is the programme's lead's and admins' alone (privacy v17,
   * "Who reads it"), wherever they hold a place: never a row of the group's,
   * and never somebody Remind reaches.
   */
  runFacilitatorUids: ReadonlySet<string>;
  /** This group's own facilitators: the people "waiting for a case from you" is said to. */
  groupFacilitatorUids: readonly string[];
  /**
   * Whether the person's week is this group's: for somebody whose place
   * records a move mid-term, the group their place belonged to in this week
   * (`RunWeekStates.belongsTo`); true for everybody else. Somebody moved into
   * the group from a later week is not one of this week's rows, counts or
   * Remind's people, and somebody moved out of it is not in the group now.
   */
  belongs: (uid: string) => boolean;
  /**
   * The week as somebody asked about reads it when the copy they work in is
   * not this group's (`RunWeekStates.copyGroupOf`): a visitor here for one
   * week is judged on their own group's copy, never on this group's. Only
   * such people are in it, so with no visit and no record it is empty.
   */
  copies: Map<string, WeekCopyRead>;
  /**
   * The course's word rule (`wordRuleOfRun`): what is left of a week lists an
   * answer over its most only on a combined form's course.
   */
  wordRule: WordRule;
};

/** One copy of the week, read for the people who work in it. */
export type WeekCopyRead = {
  tasks: TaskNeeds[];
  asks: TaskNeeds;
  pieces: WeekPiece[];
  blocks: WeekBlock[];
  facts: Map<string, PersonFacts>;
};

/** Why a week cannot be read for its card or reminded about. */
/** `notReady`: on a course of a per-course term, a week not marked ready, shut to the people taking part (`weekOpensTo`). */
export type WeekNotRead = "week" | "notBlocks" | "unpublished" | "notReady";

/**
 * ONE WEEK OF A GROUP'S PLAN, read for some people: the week as the group
 * reads it, written as blocks and published; where each of the run's people
 * stands on it; and what each person asked about did of it.
 */
export async function readGroupWeek(
  db: Firestore,
  input: { run: CourseRunDoc; group: CourseGroupDoc; weekNumber: number; uids: readonly string[]; now: Date },
): Promise<{ ok: true; read: GroupWeekRead } | { ok: false; why: WeekNotRead }> {
  const { run, group, weekNumber, now } = input;
  const sessions = resolveSessions(run, group);
  const own = sessions.find((session) => session.weekNumber === weekNumber && session.occurrence === 1) ?? null;
  if (!Number.isInteger(weekNumber) || weekNumber < 1 || !sessions.some((session) => session.weekNumber === weekNumber)) {
    return { ok: false, why: "week" };
  }
  const weekId = weekDocId(weekNumber);
  // The week and the run's live groups are asked together: neither waits for the other.
  const [{ week }, liveGroups] = await Promise.all([resolveWeekDoc(db, run.id, group.id, weekId), liveGroupsOf(db, run.id)]);
  if (!week || !isBlockWeek(week)) return { ok: false, why: "notBlocks" };
  if (!week.published) return { ok: false, why: "unpublished" };
  // On a course of a per-course term a week not marked ready is shut to the people taking part: nobody is told it is undone.
  if (await weekShutToParticipant(db, run.id, weekNumber)) return { ok: false, why: "notReady" };
  const blocks = week.blocks as WeekBlock[];
  const uids = [...new Set(input.uids.filter(Boolean))];
  const [states, facts] = await Promise.all([
    loadRunWeekStates(db, { run, liveGroups, now }),
    loadPeopleWeekFacts(db, { runId: run.id, weekNumber, blocks, uids }),
  ]);
  const copies = await visitorCopiesOf(db, { runId: run.id, group, weekNumber, weekId, states, uids });
  const wordRule = holdsARange(blocks, copies) ? await wordRuleOfRun(db, run.id) : "combined";
  return { ok: true, read: groupWeekReadOf({ group, weekNumber, weekId, blocks, sessions, own, liveGroups, states, facts, now, copies, wordRule }) };
}

/**
 * Anybody here whose copy of the week is another group's (a visitor for one
 * week): that copy, read once a copy, and their facts on it. Nobody's with no
 * visit anywhere, so then nothing is read.
 */
async function visitorCopiesOf(
  db: Firestore,
  input: { runId: string; group: CourseGroupDoc; weekNumber: number; weekId: string; states: RunWeekStates; uids: readonly string[] },
): Promise<Map<string, WeekCopyRead>> {
  const { runId, group, weekNumber, weekId, states } = input;
  const byCopy = new Map<string, string[]>();
  for (const uid of input.uids) {
    const copy = states.copyGroupOf(uid, weekNumber, group.id);
    if (copy !== group.id) byCopy.set(copy, [...(byCopy.get(copy) ?? []), uid]);
  }
  const copies = new Map<string, WeekCopyRead>();
  for (const [copy, people] of byCopy) {
    const { week: theirs } = await resolveWeekDoc(db, runId, copy, weekId);
    if (!theirs || !isBlockWeek(theirs) || !theirs.published) continue;
    const theirBlocks = theirs.blocks as WeekBlock[];
    const theirTasks = weekTaskNeeds(theirBlocks);
    const theirAsks = weekWritingNeeds(theirBlocks);
    const theirFacts = await loadPeopleWeekFacts(db, { runId, weekNumber, blocks: theirBlocks, uids: people });
    const read: WeekCopyRead = {
      blocks: theirBlocks,
      tasks: theirTasks,
      asks: theirAsks,
      pieces: weekPiecesOf(theirBlocks, theirTasks, theirAsks),
      facts: new Map([...theirFacts].map(([uid, each]) => [uid, each as PersonFacts])),
    };
    for (const uid of people) copies.set(uid, read);
  }
  return copies;
}

/**
 * Whether the week, or a visitor's own copy of it, has a written answer with
 * a fewest or a most: only then does the course's word rule change what is
 * left of anybody's week, so only then is it read.
 */
function holdsARange(blocks: readonly WeekBlock[], copies: ReadonlyMap<string, WeekCopyRead>): boolean {
  return [blocks, ...[...copies.values()].map((copy) => copy.blocks)].some((each) =>
    allBlocks(each).some((block) => block.type === "writtenAnswer" && block.words !== null),
  );
}

/** One group's week, put together from what was read for it: the one shape both readers below hand back. */
function groupWeekReadOf(input: {
  group: CourseGroupDoc;
  weekNumber: number;
  weekId: string;
  blocks: WeekBlock[];
  sessions: ResolvedSession[];
  own: ResolvedSession | null;
  liveGroups: readonly CourseGroupDoc[];
  states: RunWeekStates;
  facts: ReadonlyMap<string, unknown>;
  now: Date;
  /** A visitor's own copy of the week, by uid (`visitorCopiesOf`). */
  copies: Map<string, WeekCopyRead>;
  wordRule: WordRule;
}): GroupWeekRead {
  const { group, weekNumber, weekId, blocks, sessions, own, liveGroups, states, facts, now, copies, wordRule } = input;
  const tasks = weekTaskNeeds(blocks);
  const asks = weekWritingNeeds(blocks);
  return {
    weekNumber,
    weekId,
    blocks,
    tasks,
    asks,
    pieces: weekPiecesOf(blocks, tasks, asks),
    states,
    closed: workIsClosed(states.closesAt, now),
    sessions,
    session: own,
    sessionAt: own ? sessionInstants(own).startsAt : null,
    facts: new Map([...facts].map(([uid, each]) => [uid, each as PersonFacts])),
    runFacilitatorUids: facilitatingOnRunOf(group, liveGroups),
    groupFacilitatorUids: [...group.facilitatorUids],
    belongs: (uid) => states.belongsTo(uid, group.id, weekNumber),
    copies,
    wordRule,
  };
}

/**
 * ONE WEEK OF SEVERAL GROUPS OF A RUN, each read exactly as `readGroupWeek`
 * reads it for that group's page, with what is the same for every group
 * read once: the run's live groups and places (handed in when the caller
 * has read them already), where everybody's weeks stand, and the week's
 * answers and ticks, asked once and split by copy of the week (the run's
 * own, or a group's). A programme's Overview asks it for the week it shows,
 * so its counts are the group pages' own.
 *
 * Bounded: the run's groups and places unless handed in (one equality each),
 * its stored weeks (one equality), each group's copy of the week (two reads
 * a group), the run's answers and ticks for the week once (two equalities,
 * projected), and each person's pack records by id, per copy of the week.
 */
export async function readGroupsWeek(
  db: Firestore,
  input: {
    run: CourseRunDoc;
    groups: readonly CourseGroupDoc[];
    weekNumber: number;
    /** The people asked about in each group, by the group's id. */
    uidsOf: (groupId: string) => readonly string[];
    now: Date;
    /** The run's live groups and its places, when the caller has read them already: not read again. */
    liveGroups?: readonly CourseGroupDoc[] | null;
    enrolments?: readonly CourseEnrolmentDoc[] | null;
  },
): Promise<Map<string, { ok: true; read: GroupWeekRead } | { ok: false; why: WeekNotRead }>> {
  const { run, groups, weekNumber, now } = input;
  const out = new Map<string, { ok: true; read: GroupWeekRead } | { ok: false; why: WeekNotRead }>();
  if (groups.length === 0 || !Number.isInteger(weekNumber) || weekNumber < 1) {
    for (const group of groups) out.set(group.id, { ok: false, why: "week" });
    return out;
  }
  const weekId = weekDocId(weekNumber);
  const [liveGroups, resolved] = await Promise.all([
    input.liveGroups ? Promise.resolve(input.liveGroups) : liveGroupsOf(db, run.id),
    Promise.all(groups.map((group) => resolveWeekDoc(db, run.id, group.id, weekId))),
  ]);
  const states = await loadRunWeekStates(db, { run, liveGroups, enrolments: input.enrolments ?? null, now });
  // On a course of a per-course term a week not marked ready is shut to the people taking part (`weekOpensTo`).
  const shut = await weekShutToParticipant(db, run.id, weekNumber);

  // Which copy each group reads, and everybody reading each copy.
  type Ready = { group: CourseGroupDoc; sessions: ResolvedSession[]; own: ResolvedSession | null; blocks: WeekBlock[]; copy: string };
  const ready: Ready[] = [];
  const copies = new Map<string, { blocks: WeekBlock[]; uids: Set<string> }>();
  groups.forEach((group, index) => {
    const sessions = resolveSessions(run, group);
    if (!sessions.some((session) => session.weekNumber === weekNumber)) {
      out.set(group.id, { ok: false, why: "week" });
      return;
    }
    const { week, source } = resolved[index];
    if (!week || !isBlockWeek(week)) {
      out.set(group.id, { ok: false, why: "notBlocks" });
      return;
    }
    if (!week.published) {
      out.set(group.id, { ok: false, why: "unpublished" });
      return;
    }
    if (shut) {
      out.set(group.id, { ok: false, why: "notReady" });
      return;
    }
    const blocks = week.blocks as WeekBlock[];
    const copy = source === "group" ? `group:${group.id}` : "run";
    const own = sessions.find((session) => session.weekNumber === weekNumber && session.occurrence === 1) ?? null;
    ready.push({ group, sessions, own, blocks, copy });
    const entry = copies.get(copy) ?? { blocks, uids: new Set<string>() };
    for (const uid of input.uidsOf(group.id)) if (uid) entry.uids.add(uid);
    copies.set(copy, entry);
  });
  // The week's answers and ticks once, whatever the number of copies; each copy then reads its people's.
  const read = copies.size > 0 ? await readWeekRows(db, run.id, weekNumber) : null;
  const factsByCopy = new Map(
    await Promise.all(
      [...copies].map(
        async ([copy, { blocks, uids }]) =>
          [copy, await loadPeopleWeekFacts(db, { runId: run.id, weekNumber, blocks, uids: [...uids], read })] as const,
      ),
    ),
  );
  // The course's word rule: read at most once for the run, and only when a copy of the week holds a range.
  let ruleRead: Promise<WordRule> | null = null;
  for (const { group, sessions, own, blocks, copy } of ready) {
    const facts = factsByCopy.get(copy) ?? new Map();
    const copies = await visitorCopiesOf(db, { runId: run.id, group, weekNumber, weekId, states, uids: input.uidsOf(group.id) });
    const wordRule = holdsARange(blocks, copies) ? await (ruleRead ??= wordRuleOfRun(db, run.id)) : "combined";
    out.set(group.id, {
      ok: true,
      read: groupWeekReadOf({ group, weekNumber, weekId, blocks, sessions, own, liveGroups, states, facts, now, copies, wordRule }),
    });
  }
  return out;
}

/** The copy of the week one person is judged on: their own when it is another group's, else the group's. */
function copyOf(read: GroupWeekRead, uid: string): WeekCopyRead {
  return read.copies?.get(uid) ?? read;
}

/** One person's facts on the week, on the copy they work in, or nothing done. */
function factsOf(read: GroupWeekRead, uid: string): PersonFacts {
  return copyOf(read, uid).facts.get(uid) ?? NOTHING_DONE;
}

/** Whether one person's week is done, by the one meaning, on the copy they work in. */
export function isWeekDone(read: GroupWeekRead, uid: string): boolean {
  const facts = factsOf(read, uid);
  const copy = copyOf(read, uid);
  return weekDone({
    tasks: copy.tasks,
    state: facts.state,
    submitted: read.states.submittedOf(uid, read.weekNumber) !== null,
    asks: copy.asks,
  });
}

/** The parts of one person's week that wait on the facilitator's slip (`waitingOf`), on the copy they work in. */
export function waitingOfPerson(read: GroupWeekRead, uid: string): WaitingPart[] {
  return waitingOf(copyOf(read, uid).blocks, factsOf(read, uid).state);
}

/**
 * Whether a part of one person's week waits on the facilitator's slip and
 * nothing else is on the list Remind's email would print (`nothingLeftButSlips`),
 * on the copy they work in: Remind does not reach them about the week.
 */
export function nothingLeftButSlipsOf(read: GroupWeekRead, uid: string): boolean {
  return nothingLeftButSlips(leftOf(read, uid), waitingOfPerson(read, uid));
}

/** What is left of one person's week, as the automatic reminders list it, on the copy they work in. */
export function leftOf(read: GroupWeekRead, uid: string): WeekLeft {
  const copy = copyOf(read, uid);
  return weekLeft({ blocks: copy.blocks, tasks: copy.tasks, state: factsOf(read, uid).state, wordRule: read.wordRule });
}

// ---------------------------------------------------------------------------
// Last reminded
// ---------------------------------------------------------------------------

/** When each person was last reminded about the week, and how many each automatic reminder of its own session went to. */
export type RemindedRead = {
  last: Map<string, LastReminded | null>;
  /** The week's own session's automatic reminders: how many went, 3 days and 1 day before. */
  went: { threeDay: number; oneDay: number };
};

/**
 * WHEN EACH PERSON WAS LAST REMINDED ABOUT A WEEK: the latest of the
 * automatic reminders that went before a session covering the week (its own,
 * or the next one held after a cancelled week, which reminds about both), and
 * the latest reminder by hand, with the first name of whoever pressed. A
 * marker stamped as skipped is no reminder. By id, in one read.
 */
export async function readLastReminded(
  db: Firestore,
  input: { run: CourseRunDoc; group: CourseGroupDoc; read: Pick<GroupWeekRead, "sessions" | "weekNumber" | "weekId" | "session">; uids: readonly string[] },
): Promise<RemindedRead> {
  const { run, group, read } = input;
  const uids = [...new Set(input.uids.filter(Boolean))];
  const out: RemindedRead = { last: new Map(uids.map((uid) => [uid, null])), went: { threeDay: 0, oneDay: 0 } };
  if (uids.length === 0) return out;
  const firsts = read.sessions.filter((session) => session.occurrence === 1);
  const covering = firsts.filter((session) => coveredWeeks(read.sessions, session).includes(read.weekNumber));
  type Ask = { uid: string; how: "3-day" | "1-day" | "hand"; own: boolean };
  const asks: Ask[] = [];
  const refs: FirebaseFirestore.DocumentReference[] = [];
  for (const uid of uids) {
    for (const session of covering) {
      for (const days of WEEK_REMINDER_DAYS) {
        let id: string;
        try {
          id = weekReminderMarker(group.id, session.sessionKey, uid, days).id;
        } catch {
          continue;
        }
        refs.push(db.collection(SCHEDULER_MARKERS_COLLECTION).doc(id));
        asks.push({ uid, how: days === 3 ? "3-day" : "1-day", own: session.sessionKey === read.session?.sessionKey });
      }
    }
    refs.push(db.collection(HAND_REMINDERS_COLLECTION).doc(handReminderId(run.id, uid, read.weekId)));
    asks.push({ uid, how: "hand", own: false });
  }
  const snaps = await db.getAll(...refs);
  const byUids = new Set<string>();
  const found: Array<{ uid: string; at: Date; how: Ask["how"]; byUid: string | null }> = [];
  snaps.forEach((snap, index) => {
    if (!snap.exists) return;
    const ask = asks[index];
    const data = (snap.data() ?? {}) as Record<string, unknown>;
    if (ask.how === "hand") {
      if (data.kind !== HAND_REMINDER_KIND) return;
      const record = normalizeHandReminder(data);
      if (!record.at || record.uid !== ask.uid) return;
      if (record.byUid) byUids.add(record.byUid);
      found.push({ uid: ask.uid, at: record.at, how: "hand", byUid: record.byUid });
      return;
    }
    const sentAt = data.sentAt as { toDate?: () => Date } | Date | undefined;
    const at = sentAt instanceof Date ? sentAt : sentAt && typeof sentAt.toDate === "function" ? sentAt.toDate() : null;
    if (!at || Number.isNaN(at.getTime())) return;
    if (ask.own) {
      if (ask.how === "3-day") out.went.threeDay += 1;
      else out.went.oneDay += 1;
    }
    found.push({ uid: ask.uid, at, how: ask.how, byUid: null });
  });
  const names = new Map<string, string>();
  if (byUids.size > 0) {
    const docs = await db.getAll(...[...byUids].map((uid) => db.collection("users").doc(uid)));
    for (const doc of docs) if (doc.exists) names.set(doc.id, firstNameOfUser((doc.data() ?? {}) as Record<string, unknown>));
  }
  for (const uid of uids) {
    out.last.set(
      uid,
      latestReminder(
        found
          .filter((each) => each.uid === uid)
          .map((each) => ({ at: each.at.toISOString(), how: each.how, byName: each.byUid ? names.get(each.byUid) || null : null })),
      ),
    );
  }
  return out;
}

// ---------------------------------------------------------------------------
// Who Remind reaches
// ---------------------------------------------------------------------------

/** One person a Remind would email, with everything its email and its preview say of them. */
export type RemindPerson = {
  uid: string;
  address: string;
  /** The name the account goes by, with no placeholder: "" when none. For the greeting. */
  ownName: string;
  due: WeekDue;
  left: WeekLeft;
};

/**
 * WHO A REMIND ABOUT ONE WEEK REACHES NOW: the group's notice audience (its
 * told places at their addresses, deduped and unsuppressed) whose week asked
 * about is the group's (`read.belongs`), each held to
 * `notRemindedBecause` (never the presser, never anybody who facilitates a
 * live group of the run, this one or another, never somebody whose week is
 * done, or with a part waiting on the facilitator's slip and nothing else
 * on their list, or who joined it late, nobody once the programme has closed),
 * narrowed to one person when asked. The preview's count and the press's
 * are this one function's. The page's button counts the same rule from its
 * rows (`remindableOf`) and reads no address: the preview says who an
 * address leaves out.
 */
export async function readRemindAudience(
  db: Firestore,
  input: { run: CourseRunDoc; group: CourseGroupDoc; read: GroupWeekRead; presserUid: string; onlyUid?: string | null },
): Promise<{ people: RemindPerson[]; refusal: string | null }> {
  const { run, group, read, presserUid } = input;
  if (read.closed) return { people: [], refusal: null };
  // The people in the group NOW whose week asked about is the group's
  // (`remindableOf` asks `read.belongs`): Remind is the group's facilitators
  // asking for work they read, and who reads whose work is the group
  // somebody is in now, as the page's rows are; somebody moved in from a
  // later week did this week elsewhere, against another copy, and is never
  // reminded about it here. When each is due is their own week's session
  // (`dueOf`).
  const audience = await resolveNoticeAudience(db, run.id, LANE, { groupId: group.id });
  if (audience.refusal) return { people: [], refusal: audience.refusal };
  const people: RemindPerson[] = [];
  for (const member of audience.members) {
    if (input.onlyUid && member.uid !== input.onlyUid) continue;
    if (member.groupId !== group.id) continue;
    // The notice audience holds only places Publish has told.
    if (!remindableOf(read, { uid: member.uid, told: true, presserUid })) continue;
    const due = read.states.dueOf(member.uid, read.weekNumber);
    people.push({ uid: member.uid, address: member.address, ownName: member.ownName, due, left: leftOf(read, member.uid) });
  }
  return { people, refusal: null };
}

/**
 * Whether Remind reaches one person of the group about the week, by
 * `notRemindedBecause`, and only when the week is the group's for them
 * (`read.belongs`), before any address is asked: the preview's audience, the
 * page's rows and the reading view's empty week all ask this.
 */
export function remindableOf(read: GroupWeekRead, person: { uid: string; told: boolean; presserUid: string }): boolean {
  return (
    read.belongs(person.uid) &&
    notRemindedBecause({
      uid: person.uid,
      presserUid: person.presserUid,
      facilitatorUids: [...read.runFacilitatorUids],
      told: person.told,
      weekDone: isWeekDone(read, person.uid),
      nothingLeftButSlips: nothingLeftButSlipsOf(read, person.uid),
      due: read.states.dueOf(person.uid, read.weekNumber),
      closed: read.closed,
    }) === null
  );
}

// ---------------------------------------------------------------------------
// The card
// ---------------------------------------------------------------------------

/** What the card says of the automatic reminders before this week's own session. */
function automaticOf(weekReminders: boolean, read: GroupWeekRead, went: RemindedRead["went"], now: Date): AutomaticReminders {
  if (!weekReminders) return { kind: "off" };
  const session = read.session;
  if (!session || session.cancelled || !session.dateKey || !read.sessionAt) return { kind: "undated" };
  if (read.sessionAt.getTime() <= now.getTime()) return { kind: "stopped" };
  const at = (days: number) => weekEmailSendAt(session.dateKey, days)?.toISOString() ?? null;
  return { kind: "on", threeDay: { at: at(3), went: went.threeDay }, oneDay: { at: at(1), went: went.oneDay } };
}

/** Everything one week's card is worked out from, read before the names it is drawn with. */
export type GroupWeekWorkRead = {
  read: GroupWeekRead;
  reminded: RemindedRead;
  automatic: AutomaticReminders;
};

/**
 * THE READS BEHIND ONE WEEK'S CARD, which need nothing but who holds a place
 * (`uids`, and for the programme's lead and admins the group's facilitators
 * too), so the group's page asks them beside its own reads and names. Null
 * for a week with nothing to count (not written as blocks, or not
 * published). Nothing Remind's preview alone needs is read here: no
 * subscription list and no address.
 *
 * The week and the run's live groups together, then where everybody stands
 * and what each person did together, then when each fellow was last
 * reminded beside whether the automatic reminders are switched on.
 */
export async function readGroupWeekWork(
  db: Firestore,
  input: { run: CourseRunDoc; group: CourseGroupDoc; weekNumber: number; uids: readonly string[]; now: Date },
): Promise<GroupWeekWorkRead | null> {
  const { run, group, weekNumber, now } = input;
  const got = await readGroupWeek(db, { run, group, weekNumber, uids: input.uids, now });
  if (!got.ok) return null;
  const { read } = got;
  const [reminded, switches] = await Promise.all([
    // A facilitator's own week has no "Last reminded": it is no row.
    readLastReminded(db, { run, group, read, uids: input.uids.filter((uid) => !read.runFacilitatorUids.has(uid)) }),
    readJobSwitches(db).catch(() => ({ weekReminders: false, weekOpenEmail: false })),
  ]);
  return { read, reminded, automatic: automaticOf(switches.weekReminders, read, reminded.went, now) };
}

/**
 * ONE WEEK'S CARD ON A GROUP'S PAGE, as its viewer may read it, from
 * `readGroupWeekWork`'s reads. Pure.
 *
 * WHO IS IN IT: the group's fellows the page lists (`people`), less anybody
 * who facilitates a live group of the run, this one or another, whoever is
 * looking. A facilitator's own week, and so whether it was late, is read for
 * the programme's lead and admins only (`readsOwnWork`, with the group's own
 * facilitators in `ownPeople`, and anybody in `people` who facilitates
 * another group beside them) and counted in no number.
 *
 * WHO HAS A REMIND: each row Remind reaches by `remindableOf`, the rule the
 * preview's audience keeps, worked out from the rows with no address read.
 * The button's count is theirs; the preview then says who it emails.
 */
export function groupWeekWorkView(
  worked: GroupWeekWorkRead,
  input: {
    /** Who is looking: never in Remind's count. */
    viewerUid: string;
    /** The group's people holding a place, named as the page names them, and whether Publish has told them. */
    people: ReadonlyArray<{ uid: string; name: string; firstName: string; told: boolean }>;
    /**
     * Somebody from another group at the week's session for one week (a
     * one-week visit): a row of their own, marked as visiting, whose week its
     * facilitators read through the row; never reached by this group's
     * Remind, which is their own group's to press. Empty or absent with none.
     */
    visitors?: ReadonlyArray<{ uid: string; name: string; firstName: string }>;
    /** The programme's lead and admins: a facilitator's own week is theirs to read. */
    readsOwnWork: boolean;
    /**
     * The group's facilitators, for `readsOwnWork` alone. One with no place
     * in the group is listed only once they have done something of the week.
     */
    ownPeople: ReadonlyArray<{ uid: string; name: string; firstName: string; seatedHere: boolean }>;
    /** Every lead's first name (one, or each lead's, the lead first); null with none who stands. */
    leadFirstName: LeadNames;
    now: Date;
  },
): GroupWeekWorkView {
  const { read, reminded, automatic } = worked;
  const { viewerUid, readsOwnWork, leadFirstName, now } = input;
  const weekNumber = read.weekNumber;
  const sessionStarted = Boolean(read.sessionAt && read.sessionAt.getTime() <= now.getTime());
  // The week's rows are the group's people whose week this is: somebody moved
  // into the group from a later week is on neither group's card for a week
  // before the move (`read.belongs`), and is read through their name instead.
  const fellows = input.people.filter((person) => !read.runFacilitatorUids.has(person.uid) && read.belongs(person.uid));
  // Somebody holding a place here who facilitates another group: apart, as the group's own facilitators are.
  const facilitatingElsewhere = input.people.filter((person) => read.runFacilitatorUids.has(person.uid));
  const ownPeople = readsOwnWork
    ? [
        ...input.ownPeople,
        ...facilitatingElsewhere
          .filter((person) => !input.ownPeople.some((own) => own.uid === person.uid))
          .map((person) => ({ uid: person.uid, name: person.name, firstName: person.firstName, seatedHere: true })),
      ]
    : [];

  // Each person on the copy they work in: a visitor's cells are their own copy's pieces, by kind.
  const stateOf = (uid: string) =>
    personWeekStateOf({
      tasks: copyOf(read, uid).tasks,
      asks: copyOf(read, uid).asks,
      pieces: copyOf(read, uid).pieces,
      facts: factsOf(read, uid),
      submittedAt: read.states.submittedOf(uid, weekNumber),
      due: read.states.dueOf(uid, weekNumber),
      waiting: waitingOfPerson(read, uid),
    });

  const rows: WorkRow[] = [
    ...fellows.map((person) => ({ ...person, visiting: false })),
    ...(input.visitors ?? []).filter((person) => !fellows.some((fellow) => fellow.uid === person.uid)).map((person) => ({ ...person, told: true, visiting: true })),
  ].map((person) => {
    const state = stateOf(person.uid);
    const latePieces = state.pieces.filter((piece) => piece.bucket === "done-late");
    return {
      uid: person.uid,
      name: person.name,
      firstName: person.firstName,
      week: { bucket: state.bucket, text: state.text, detail: state.detail },
      pieces: state.pieces.map((piece) => ({
        key: piece.key,
        bucket: piece.bucket,
        text: pieceCellWords(piece),
        late: lateDetail(piece.lateMs),
      })),
      lastReminded: reminded.last.get(person.uid) ?? null,
      recent: remindedRecently(reminded.last.get(person.uid) ?? null, now),
      // Never this group's Remind for a visitor: their own group's reaches them.
      remindable: !person.visiting && remindableOf(read, { uid: person.uid, told: person.told, presserUid: viewerUid }),
      ...(person.visiting ? { visiting: true } : {}),
      late:
        state.bucket === "done-late"
          ? {
              line: lateLineWords(
                latePieces.map((piece) => ({ key: piece.key, title: read.pieces.find((each) => each.key === piece.key)?.title ?? "" })),
                state.progress.doneAt,
              ),
              detail: lateDetail(state.lateMs) ?? "",
            }
          : null,
    };
  });

  const ownRows: OwnWeekRow[] = ownPeople.flatMap((person) => {
    const state = stateOf(person.uid);
    if (!person.seatedHere && !state.progress.started && !state.progress.weekDone) return [];
    return [
      {
        uid: person.uid,
        name: facilitatorRowName(person.name),
        line: ownWeekLine({ firstName: person.firstName, weekNumber, text: state.text, leadFirstName }),
        bucket: state.bucket,
        late: lateDetail(state.lateMs),
      },
    ];
  });
  // Null for anybody but the lead and admins; an empty list for them when no facilitator has a week to show.
  const own: OwnWeekRow[] | null = ownPeople.length > 0 ? ownRows : null;

  // How many of the group's own people are waiting for a slip, whatever else they have done: to the group's facilitator, "from you".
  const waiting = waitingCountWords(
    rows.filter((row) => !row.visiting).map((row) => waitingOfPerson(read, row.uid)),
    (read.groupFacilitatorUids ?? []).includes(viewerUid),
  );

  return {
    weekNumber,
    sessionStarted,
    closed: read.closed,
    pieces: read.pieces.map((piece) => ({ key: piece.key, label: pieceLabel(piece.key, piece.title), title: piece.title })),
    doneMeans: doneMeansWords(read.pieces),
    rows,
    ...(waiting ? { waiting } : {}),
    own,
    remind: read.closed ? null : { count: rows.filter((row) => row.remindable).length },
    automatic: automaticRemindersWords(automatic),
  };
}
