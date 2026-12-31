import "server-only";
import { isAddressableId } from "@/lib/addressableId";
import { londonDayLabel } from "@/lib/courses/londonLabels";
import { runSessionPlaces } from "@/lib/courses/sessionReports/readers";
import { dueSessionOf, ownGroupOf, type DuePlace } from "@/lib/courses/dueAt/rule";
import { visitingFromWords } from "@/lib/courses/visit/words";
import { courseEnrolmentId, normalizeCourseEnrolment, type EnrolmentAttendanceRollup } from "@/lib/firestore/courseEnrolments";
import { normalizeCourseRun } from "@/lib/firestore/courses";
import { COURSE_SESSION_REPORTS_COLLECTION, committeeSettledPatch, normalizeSessionReport } from "@/lib/firestore/courseSessionReports";
import { openSuggestionsIn, type NoteRow } from "./model";
import { heldReader, suggestedForCommittee, type NotesAdminReader } from "./reader";

/**
 * THE ADMINS' LIST OF PEOPLE FACILITATORS SUGGESTED FOR THE COMMITTEE, and
 * how an admin settles a line on it, on the server. Everything here takes a
 * reader minted by `forAdmin` (`./reader.ts`) and refuses anything else, and
 * reads the suggestions only through `suggestedForCommittee`, so the list is
 * an admin's alone and never holds the reader's own suggestions.
 *
 * ONE ROW A PERSON: their latest open suggestion, with how many more there
 * are, the course and group it came from (and, for a session they came to
 * on a one-week visit, the group they came from, in the register's words),
 * who wrote it and when, and their record on that course so far: the
 * sessions they came to, from their place's stored attendance
 * (`courseEnrolments.attendance`, one read by id a person; the same place
 * says whether that week was a visit). Nothing of their coursework: no count
 * of it is stored for one person, and building one would read the whole
 * Coursework tab per course. A suggestion the session's register no longer
 * supports is not listed (`suggestedForCommittee`).
 *
 * SETTLING (`settleCommittee`): "Not now", or the Prioritise flag set
 * through the flag routes, which this file never calls. Either is stamped on
 * EVERY report that holds an open suggestion about the person, through the
 * store's own patch (`committeeSettledPatch`, which keeps `aboutUids` and
 * `staffUids`), in one transaction that reads each report again first. A
 * suggestion in a report written later is open again; the same report
 * saved again by its writer keeps the stamp, as every save keeps staff's
 * lines whole.
 *
 * Reading the list reads no flag and records no opening. Nobody is emailed,
 * and the person is never told.
 */

/** How an admin settled a line: the Prioritise flag set, or not now. */
export type CommitteeSettleHow = "flag" | "not-now";

export const COMMITTEE_SETTLE_HOWS: readonly CommitteeSettleHow[] = ["flag", "not-now"];

/** One person on the list, as the page draws them: words ready to draw, and the ids a press needs. */
export type CommitteeRow = {
  uid: string;
  /** Their name by the names rule for the admin looking. */
  name: string;
  /** "{course}, {group}" of their latest suggestion. */
  where: string;
  /** "Visiting from {group}" when they came to that session on a one-week visit from their own group, else "". */
  visiting: string;
  /** The course record their latest suggestion is on: what a Prioritise flag starts about. */
  runId: string;
  /** Who wrote their latest suggestion, by the names rule; the reports' own word when that account has gone. */
  by: string;
  /** "{day}, week {n}" of the session it was written about. */
  when: string;
  /** Its note, "" for none. */
  note: string;
  /** How many other open suggestions there are about them. */
  more: number;
  /** "{n} of {m} sessions" on that course, from their place's stored attendance. */
  sessions: string;
};

export const COMMITTEE_WORDS = {
  untitledCourse: "Untitled course",
  /** The reports page's own word for a group with no name (`sessionPlacesOf`). */
  untitledGroup: "Untitled group",
  noSessions: "No sessions counted yet",
} as const;

/** "Wed 21 Apr, week 8", or "Week 8" when the session's day cannot be read. */
export function suggestionWhenWords(weekNumber: number, startsAt: Date | null): string {
  return startsAt ? `${londonDayLabel(startsAt)}, week ${weekNumber}` : `Week ${weekNumber}`;
}

/** "4 of 5 sessions" from a place's stored attendance: the sessions they came to (in full, late or leaving early) of those held. */
export function sessionsWords(rollup: EnrolmentAttendanceRollup | null): string {
  if (!rollup || rollup.sessionsHeld === 0) return COMMITTEE_WORDS.noSessions;
  const came = rollup.attendedInFull + rollup.late + rollup.leftEarly;
  return `${came} of ${rollup.sessionsHeld} ${rollup.sessionsHeld === 1 ? "session" : "sessions"}`;
}

/** The latest of a person's suggestions: the newest saved, the later session on a tie. */
export function latestSuggestion<T extends Pick<NoteRow, "at">>(rows: readonly T[]): T {
  return rows.reduce((best, row) => ((row.at?.getTime() ?? 0) >= (best.at?.getTime() ?? 0) ? row : best));
}

/** THE LIST, for an admin: one row a person with an open suggestion, the newest first. */
export async function committeeRows(reader: NotesAdminReader): Promise<CommitteeRow[]> {
  heldReader(reader);
  const people = (await suggestedForCommittee(reader)).filter((person) => person.rows.length > 0);
  if (people.length === 0) return [];
  const { db } = reader;
  const latest = people.map((person) => ({ person, row: latestSuggestion(person.rows) }));
  const runIds = [...new Set(latest.map(({ row }) => row.runId))].filter(isAddressableId);
  const seatIds = latest.map(({ person, row }) => courseEnrolmentId(row.runId, person.uid)).filter(isAddressableId);
  const [runSnaps, placeReaders, seatSnaps] = await Promise.all([
    runIds.length > 0 ? db.getAll(...runIds.map((id) => db.collection("courseRuns").doc(id))) : Promise.resolve([]),
    Promise.all(runIds.map((id) => runSessionPlaces(db, id))),
    seatIds.length > 0 ? db.getAll(...seatIds.map((id) => db.collection("courseEnrolments").doc(id))) : Promise.resolve([]),
  ]);
  const courseOf = new Map(
    runSnaps.map((snap) => [snap.id, snap.exists ? normalizeCourseRun(snap.id, snap.data() ?? {}).courseTitle.trim() : ""] as const),
  );
  const placesOf = new Map(runIds.map((id, at) => [id, placeReaders[at]] as const));
  const seatOf = new Map(
    seatSnaps.map((snap) => [snap.id, snap.exists ? normalizeCourseEnrolment(snap.id, snap.data() ?? {}) : null] as const),
  );
  return latest.map(({ person, row }) => {
    const placeOf = placesOf.get(row.runId);
    const place = placeOf?.(row.groupId, row.sessionKey) ?? null;
    const seat = seatOf.get(courseEnrolmentId(row.runId, person.uid)) ?? null;
    return {
      uid: person.uid,
      name: person.name,
      where: `${courseOf.get(row.runId) || COMMITTEE_WORDS.untitledCourse}, ${place?.groupName ?? COMMITTEE_WORDS.untitledGroup}`,
      visiting: visitingWordsOf(seat, row, (groupId) => placeOf?.(groupId, row.sessionKey).groupName ?? COMMITTEE_WORDS.untitledGroup),
      runId: row.runId,
      by: row.writerName,
      when: suggestionWhenWords(row.weekNumber, place?.sessionAt ?? null),
      note: row.mention.note,
      more: person.rows.length - 1,
      sessions: sessionsWords(seat?.attendance ?? null),
    };
  });
}

/**
 * "Visiting from {group}", the host's register's own words, when the note is
 * about a session the person came to on a one-week visit: by the one rule of
 * who is due where (`dueSessionOf`), they were due that week at the report's
 * group's session as a visitor, from the group they belong to that week
 * (`ownGroupOf`). "" otherwise. `groupNameOf` names a group of the run.
 */
export function visitingWordsOf(
  seat: DuePlace | null,
  row: Pick<NoteRow, "groupId" | "weekNumber">,
  groupNameOf: (groupId: string) => string,
): string {
  if (!seat) return "";
  const due = dueSessionOf(seat, row.weekNumber);
  const own = ownGroupOf(seat, row.weekNumber);
  if (!due || due.how !== "visiting" || due.groupId !== row.groupId || !own) return "";
  return visitingFromWords(groupNameOf(own));
}

/**
 * SETTLE ONE PERSON'S LINE: stamp `how`, with the admin and the time, on
 * every report that holds an open suggestion about them, through the store's
 * patch, in one transaction that reads each report again and leaves one
 * settled meanwhile as it is. Answers how many reports it stamped: none
 * when nothing about them is open (another admin got there first, or the
 * uid is the admin's own), which is the same end.
 */
export async function settleCommittee(reader: NotesAdminReader, uid: string, how: CommitteeSettleHow, now: Date = new Date()): Promise<number> {
  heldReader(reader);
  if (!COMMITTEE_SETTLE_HOWS.includes(how) || !isAddressableId(uid)) return 0;
  const open = (await suggestedForCommittee(reader)).find((person) => person.uid === uid);
  if (!open) return 0;
  const { db } = reader;
  const refs = [...new Set(open.rows.map((row) => row.reportId))]
    .filter(isAddressableId)
    .map((id) => db.collection(COURSE_SESSION_REPORTS_COLLECTION).doc(id));
  if (refs.length === 0) return 0;
  return db.runTransaction(async (tx) => {
    const snaps = await tx.getAll(...refs);
    let stamped = 0;
    for (const snap of snaps) {
      if (!snap.exists) continue;
      const data = snap.data() ?? {};
      const report = normalizeSessionReport(snap.id, data);
      if (!report || !openSuggestionsIn([report]).some((each) => each.uid === uid)) continue;
      tx.update(snap.ref, committeeSettledPatch(data, uid, { byUid: reader.uid, at: now, how }));
      stamped += 1;
    }
    return stamped;
  });
}
