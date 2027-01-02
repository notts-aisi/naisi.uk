import {
  isSentReport,
  normalizeMentions,
  type CommitteeSettled,
  type CourseSessionReportDoc,
  type ReportMention,
  type SpokenTo,
} from "@/lib/firestore/courseSessionReports";

/**
 * FACILITATORS' NOTES ABOUT PEOPLE, pure: what a facilitator may note about
 * somebody who came to a session ("Hadn’t done the reading", "Stood out",
 * "One for the committee", each with an optional note), the rule that makes a
 * second note, the open suggestions for the committee, and what each reader
 * is shown.
 *
 * WHERE THEY ARE KEPT. On the facilitator's session report, on a course an
 * intake names (`answers.mentions` on a report in two parts,
 * `src/lib/firestore/courseSessionReports.ts`). Only a SENT report counts: part
 * one saved without part two is the writer's own and nobody else's.
 *
 * WHO READS THEM. The course's lead and admins, through the server reader
 * beside this file (`./reader.ts`), whose functions each take a reader minted
 * by its own gate. The list across every course is the admins' alone, and so
 * is how an admin settled a suggestion (the Prioritise flag is the admins').
 * The person and their group are shown nothing, anywhere. The writer reads
 * their own back on their own form.
 *
 * WORDS. A facilitator's remark is a NOTE; "flag" means only the admins' note
 * on a person's record.
 */

export type { ReportMention };
export { normalizeMentions };

/** The three choices, in the order the form offers them. */
export const NOTE_KINDS = ["notRead", "stoodOut", "committee"] as const;

export type NoteKind = (typeof NOTE_KINDS)[number];

/** Each choice's words, the same on the facilitator's form and on every staff page. */
export const NOTE_WORDS: Record<NoteKind, string> = {
  notRead: "Hadn’t done the reading",
  stoodOut: "Stood out",
  committee: "One for the committee",
};

/** The choices one mention makes, in the form's order. */
export function noteKindsOf(mention: Pick<ReportMention, NoteKind>): NoteKind[] {
  return NOTE_KINDS.filter((kind) => mention[kind]);
}

/** "Marit Vosper: Hadn’t done the reading, Stood out", for a staff page. */
export function mentionLineWords(name: string, mention: Pick<ReportMention, NoteKind>): string {
  return `${name}: ${noteKindsOf(mention)
    .map((kind) => NOTE_WORDS[kind])
    .join(", ")}`;
}

/** How many sessions holding "Hadn’t done the reading" about one person make a second note. */
export const SECOND_NOTE_AT = 2;

/** One session of one group, as the second-note rule counts sessions: two writers on one session count once. */
export type NotedSession = { groupId: string; sessionKey: string; weekNumber: number; occurrence: number };

/** One mention, read off the sent report that holds it. */
export type NoteRow = NotedSession & {
  reportId: string;
  runId: string;
  /** Null once the writer's account is deleted. */
  writerUid: string | null;
  mention: ReportMention;
  /** When part one holding it was last saved, else when the report was last sent. */
  at: Date | null;
};

/** Every mention on these reports, from sent reports in two parts alone, about `uid` when one is given. */
export function noteRowsOf(reports: readonly CourseSessionReportDoc[], uid?: string): NoteRow[] {
  const rows: NoteRow[] = [];
  for (const report of reports) {
    if (!report.twoPart || !isSentReport(report)) continue;
    for (const mention of report.twoPart.mentions) {
      if (uid !== undefined && mention.uid !== uid) continue;
      rows.push({
        reportId: report.id,
        runId: report.runId,
        groupId: report.groupId,
        sessionKey: report.sessionKey,
        weekNumber: report.weekNumber,
        occurrence: report.occurrence,
        writerUid: report.writerUid,
        mention,
        at: report.twoPart.mentionsSavedAt ?? report.updatedAt ?? report.sentAt,
      });
    }
  }
  return rows.sort(
    (a, b) =>
      a.weekNumber - b.weekNumber ||
      a.occurrence - b.occurrence ||
      a.groupId.localeCompare(b.groupId) ||
      a.reportId.localeCompare(b.reportId),
  );
}

const sessionId = (session: Pick<NotedSession, "groupId" | "sessionKey">) => `${session.groupId}\u0000${session.sessionKey}`;

/** The different sessions these rows sit on, oldest first. */
export function sessionsOfRows(rows: readonly NoteRow[]): NotedSession[] {
  const seen = new Map<string, NotedSession>();
  for (const row of rows) {
    if (!seen.has(sessionId(row))) {
      seen.set(sessionId(row), { groupId: row.groupId, sessionKey: row.sessionKey, weekNumber: row.weekNumber, occurrence: row.occurrence });
    }
  }
  return [...seen.values()].sort((a, b) => a.weekNumber - b.weekNumber || a.occurrence - b.occurrence || a.groupId.localeCompare(b.groupId));
}

/**
 * SOMEBODY WITH A SECOND NOTE on one course: "Hadn’t done the reading" about
 * them on `SECOND_NOTE_AT` or more different sessions, whoever wrote each.
 *
 * `open` is whether the lead is still to be prompted: some report holding
 * such a note carries no "spoken to" for them. Marking it writes the line on
 * each report counted, so another such note, on a report not yet marked,
 * opens it again. `spokenTo` is the latest such line, or null. `writerUids`
 * is who wrote the notes it counts, once each, sorted (a writer whose account
 * has gone is not among them: `writerGone` says whether one of the notes it
 * counts has such a writer).
 *
 * `keep` leaves a row out of everything here (the reader keeps only a note
 * the session's register still supports); every row by default.
 */
export type SecondNote = { uid: string; sessions: NotedSession[]; writerUids: string[]; writerGone: boolean; open: boolean; spokenTo: SpokenTo | null };

export function secondNotesIn(reports: readonly CourseSessionReportDoc[], keep: (row: NoteRow) => boolean = () => true): SecondNote[] {
  const byPerson = new Map<string, NoteRow[]>();
  for (const row of noteRowsOf(reports)) {
    if (!row.mention.notRead || !keep(row)) continue;
    byPerson.set(row.mention.uid, [...(byPerson.get(row.mention.uid) ?? []), row]);
  }
  const reportsById = new Map(reports.map((report) => [report.id, report]));
  const out: SecondNote[] = [];
  for (const [uid, rows] of byPerson) {
    const sessions = sessionsOfRows(rows);
    if (sessions.length < SECOND_NOTE_AT) continue;
    const lines = rows.map((row) => reportsById.get(row.reportId)?.spokenTo[uid] ?? null);
    const marked = lines.filter((line): line is SpokenTo => line !== null).sort((a, b) => (b.at?.getTime() ?? 0) - (a.at?.getTime() ?? 0));
    const writerUids = [...new Set(rows.flatMap((row) => (row.writerUid ? [row.writerUid] : [])))].sort();
    const writerGone = rows.some((row) => row.writerUid === null);
    out.push({ uid, sessions, writerUids, writerGone, open: lines.some((line) => line === null), spokenTo: marked[0] ?? null });
  }
  return out.sort((a, b) => a.uid.localeCompare(b.uid));
}

/**
 * THE OPEN SUGGESTIONS FOR THE COMMITTEE, by person: every sent mention of
 * "One for the committee" whose report carries no settling of it for that
 * person. "Not now" and the Prioritise flag both settle it on that report; a
 * suggestion on another report is a new line.
 */
export type Suggestion = { uid: string; rows: NoteRow[] };

export function openSuggestionsIn(reports: readonly CourseSessionReportDoc[]): Suggestion[] {
  const reportsById = new Map(reports.map((report) => [report.id, report]));
  const byPerson = new Map<string, NoteRow[]>();
  for (const row of noteRowsOf(reports)) {
    if (!row.mention.committee) continue;
    if (reportsById.get(row.reportId)?.committeeSettled[row.mention.uid]) continue;
    byPerson.set(row.mention.uid, [...(byPerson.get(row.mention.uid) ?? []), row]);
  }
  return [...byPerson.entries()]
    .map(([uid, rows]) => ({ uid, rows }))
    .sort((a, b) => (latest(b.rows) - latest(a.rows)) || a.uid.localeCompare(b.uid));
}

const latest = (rows: readonly NoteRow[]) => Math.max(0, ...rows.map((row) => row.at?.getTime() ?? 0));

/**
 * THE SUGGESTIONS THE REGISTERS STILL SUPPORT: each person's rows kept only
 * where `cameAt` says they are still down as having come at that session,
 * and a person with none left gone, newest first as `openSuggestionsIn`
 * orders them. Nothing is settled or written: a register put right again
 * brings the suggestion back.
 */
export function standingSuggestions(suggestions: readonly Suggestion[], cameAt: (row: NoteRow) => boolean): Suggestion[] {
  return suggestions
    .map((each) => ({ uid: each.uid, rows: each.rows.filter((row) => cameAt(row)) }))
    .filter((each) => each.rows.length > 0)
    .sort((a, b) => (latest(b.rows) - latest(a.rows)) || a.uid.localeCompare(b.uid));
}

/** Who reads: the course's lead, or an admin. */
export type NoteReaderKind = "lead" | "admin";

/**
 * ONE NOTE AS A READER IS SHOWN IT. Both readers see the choices, the note,
 * the session and who wrote it, and the lead's talk once marked. Only an
 * admin is shown how a suggestion for the committee was settled (`settled`,
 * which says whether the Prioritise flag was set): the key is absent for the
 * lead. `groupName` and `sessionAt` (when the session starts, for the
 * house's own formatter to say the day) come from where the reader read the
 * run's sessions (`sessionPlacesOf`). `covering` is whether the writer took
 * the session's register in a facilitator's place (so is no facilitator of
 * the group).
 */
export type NoteView = NotedSession & {
  reportId: string;
  groupName: string;
  sessionAt: Date | null;
  writerUid: string | null;
  covering: boolean;
  notRead: boolean;
  stoodOut: boolean;
  committee: boolean;
  note: string;
  at: Date | null;
  spokenTo: SpokenTo | null;
  settled?: CommitteeSettled | null;
};

export function noteViewFor(
  kind: NoteReaderKind,
  row: NoteRow,
  report: Pick<CourseSessionReportDoc, "spokenTo" | "committeeSettled"> & { coveringFor?: readonly string[] },
  place: { groupName: string; sessionAt: Date | null },
): NoteView {
  const { mention } = row;
  const view: NoteView = {
    reportId: row.reportId,
    groupName: place.groupName,
    sessionAt: place.sessionAt,
    groupId: row.groupId,
    sessionKey: row.sessionKey,
    weekNumber: row.weekNumber,
    occurrence: row.occurrence,
    writerUid: row.writerUid,
    covering: (report.coveringFor?.length ?? 0) > 0,
    notRead: mention.notRead,
    stoodOut: mention.stoodOut,
    committee: mention.committee,
    note: mention.note,
    at: row.at,
    spokenTo: mention.notRead ? (report.spokenTo[mention.uid] ?? null) : null,
  };
  if (kind === "admin") view.settled = mention.committee ? (report.committeeSettled[mention.uid] ?? null) : null;
  return view;
}

/**
 * "You noted this in week 5 too, so Odile will be asked to talk to Bastian.",
 * under the note, from the writer's own earlier notes. NOT DRAWN until the
 * lead is prompted on their Home after a second note: the sentence promises
 * that prompt. `leadFirstNames` is every lead's first name; with no lead
 * there is nobody to prompt, so it says nothing ("").
 */
export function notedBeforeWords(weekNumber: number, leadFirstNames: string, firstName: string): string {
  if (!leadFirstNames.trim()) return "";
  return `You noted this in week ${weekNumber} too, so ${leadFirstNames.trim()} will be asked to talk to ${firstName.trim() || "them"}.`;
}

/** One of the writer's own earlier sessions holding "Hadn’t done the reading" about somebody. */
export type EarlierNote = Pick<NotedSession, "sessionKey" | "weekNumber" | "occurrence">;

/**
 * THE WRITER'S OWN EARLIER NOTES of "Hadn’t done the reading" about one
 * person on one course, before the session they are writing about: from the
 * reports they sent, never another facilitator's.
 */
export function ownEarlierIn(
  reports: readonly CourseSessionReportDoc[],
  input: { writerUid: string; uid: string; before: Pick<NotedSession, "weekNumber" | "occurrence"> },
): EarlierNote[] {
  const { writerUid, uid, before } = input;
  return sessionsOfRows(
    noteRowsOf(
      reports.filter((report) => report.writerUid !== null && report.writerUid === writerUid),
      uid,
    ).filter((row) => row.mention.notRead),
  )
    .filter((session) => session.weekNumber < before.weekNumber || (session.weekNumber === before.weekNumber && session.occurrence < before.occurrence))
    .map(({ sessionKey, weekNumber, occurrence }) => ({ sessionKey, weekNumber, occurrence }));
}
