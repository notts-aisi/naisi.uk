/**
 * `courseSessionReports/{id}`: a facilitator's report on one session of their
 * group, written straight after the register: how it went, what went well,
 * what didn't, what seemed unclear, who engaged well and why, who seemed not
 * to have done the readings, who might need a hand, and anything for the
 * programme's lead or admins.
 *
 * NOT A SURVEY AND NOT A NOTE. It is a course record written by staff about
 * named people, read with those names by the programme's lead and admins
 * (privacy policy v15, "Session reports"). It is never filed in the notes
 * admins keep about a person (`src/lib/memberNotes/`), and
 * `tests/course-session-reports.test.mjs` lists every file that addresses
 * this collection, so a reader added anywhere else fails.
 *
 * ONE REPORT PER WRITER PER SESSION, by its id (`sessionReportId`): run,
 * group, session and writer. Two facilitators of a group write two reports
 * on the same session, and neither reads the other's.
 *
 * PEOPLE ARE STORED BY ACCOUNT, never by a typed name: each answer that picks
 * people holds their uids (with the words written about each one), and
 * `aboutUids` holds every uid the answers pick, so a person can be found and
 * taken out. Names typed into the free-text answers cannot be found, and
 * stay, as they do in a group's notes.
 *
 * WRITTEN AND READ ONLY ON THE SERVER. The one writer is the report route
 * (`src/app/api/courses/groups/[groupId]/session-report/route.ts`), and every
 * read goes through `src/lib/courses/sessionReports/`. `firestore.rules`
 * refuses every browser, admins included.
 *
 * WHAT TAKES IT AWAY: destroying the run deletes every report on it; deleting
 * an account takes that person's entries out of every report that picks them,
 * and keeps the reports the account wrote with no writer at all
 * (`src/lib/firestore/accountDeletion.ts`), as a register keeps the notes on
 * it. Part one of a report in two parts its writer never sent is deleted
 * with the writer's account instead: nobody else could read it.
 *
 * TWO KINDS OF REPORT. A course of an older combined form keeps the eight
 * questions below, exactly as they were stored. A course that an intake of a
 * per-course term names takes the report in two parts (`kind: "two-part"`,
 * written only by the same route): first "Anybody to mention?", a
 * facilitator's notes about the people who came (`answers.mentions`), then
 * three questions (`answers.howWord`, `answers.forLead`, `answers.wantsHand`
 * with `answers.handNote`). Part one is saved on its own press
 * (`mentionsSavedAt`) and leaves the report NOT SENT (`sentAt` stored as
 * null) until part two is sent; every reader of reports reads only those
 * sent (`isSentReport`), except the writer's own form.
 *
 * FACILITATORS' NOTES ABOUT PEOPLE are read by the course's lead and admins
 * alone, through one module (`src/lib/courses/facilitatorNotes/`), and are
 * never shown to the person or their group. Beside them the report keeps what
 * staff do about them, which the writer's later save never touches:
 * `spokenTo` (uid to who marked the lead's talk with them, and when),
 * `committeeSettled` (uid to how an admin settled "One for the committee":
 * the Prioritise flag set, or not now) and `followUp` (somebody followed up
 * the hand the writer asked for). `forCommittee` is true while any mention
 * is one for the committee, so the admins' list is one equality. Every uid
 * those maps are keyed by is in `aboutUids` too, and every member of staff
 * named inside them (`byUid`, `doneByUid`) is in `staffUids`, so an account
 * deletion finds both with one `array-contains` each. A staff writer writes a
 * line only through this file's patches (`spokenToPatch`,
 * `committeeSettledPatch`, `followUpPatch`), which keep both arrays.
 *
 * Pure, with no imports, so the form in the browser reads its limits here.
 */

export const COURSE_SESSION_REPORTS_COLLECTION = "courseSessionReports";

/** The stored mark of a report taken in two parts, on an intake's course. Absent on the eight questions. */
export const TWO_PART_REPORT = "two-part";

/** "How did it go?" on a report in two parts, by fixed id, best first. */
export const HOW_WORDS = ["really-well", "well", "mixed", "hard-going"] as const;

export type HowWord = (typeof HOW_WORDS)[number];

/**
 * The questions, by their fixed ids, in the order the form asks them. The
 * answers are keyed by these ids, so the questions' words can change (or
 * become editable) without touching a stored report.
 */
export const SESSION_REPORT_QUESTIONS = [
  "how",
  "wentWell",
  "didnt",
  "unclear",
  "engaged",
  "notRead",
  "needsHand",
  "forLead",
] as const;

export type SessionReportQuestion = (typeof SESSION_REPORT_QUESTIONS)[number];

/** The option under "What seemed unclear" that is none of the week's parts. */
export const SOMETHING_ELSE = "something-else";

/** The top of "How did the session go?": 1 to `HOW_TOP`. */
export const HOW_TOP = 5;

export const SESSION_REPORT_LIMITS = {
  /** Each free-text answer: what went well, what didn't, anything for the lead. */
  text: 2000,
  /** What made somebody stand out, or a word about somebody who might need a hand. */
  aboutOne: 300,
  /** The most people one answer can pick: a register's most rows. */
  people: 100,
  /** The most parts of a week one report keeps. */
  parts: 40,
  /** The longest part title kept, in characters. */
  partTitle: 200,
  /** What would help, beside "Yes, please" to a hand, on a report in two parts. */
  handNote: 500,
} as const;

/**
 * ONE PERSON A FACILITATOR MENTIONS after a session, on a report in two
 * parts: any of the three choices, and a note about them ("" for none, at
 * most `SESSION_REPORT_LIMITS.aboutOne`). A person with no choice has no
 * entry at all.
 */
export type ReportMention = { uid: string; notRead: boolean; stoodOut: boolean; committee: boolean; note: string };

/** The answers only a report in two parts has. Empty on a report of the eight questions. */
export type TwoPartAnswers = {
  howWord: HowWord | null;
  /** "Do you want a hand with anything?": true, false, or null when not answered. */
  wantsHand: boolean | null;
  /** What would help; kept only beside `wantsHand: true`. */
  handNote: string;
  mentions: ReportMention[];
};

/** A report in two parts, as read: its own answers and when part one was last saved. */
export type TwoPartRead = TwoPartAnswers & { mentionsSavedAt: Date | null };

/** The lead's talk with somebody after a second note, as staff marked it. */
export type SpokenTo = { byUid: string | null; at: Date | null };

/** How an admin settled "One for the committee" about somebody: the Prioritise flag set, or not now. */
export type CommitteeSettled = { byUid: string | null; at: Date | null; how: "flag" | "not-now" };

/** Somebody followed up the hand the writer asked for. */
export type FollowUp = { doneByUid: string | null; doneAt: Date | null };

/** One person an answer picks, with the words written about them ("" for none). */
export type ReportPick = { uid: string; note: string };

/** A part of the week as it read when the report was written. */
export type ReportPart = { id: string; title: string };

export type SessionReportAnswers = {
  /** 1 to 5; null only on a stored report that has lost it. */
  how: number | null;
  wentWell: string;
  didnt: string;
  /** Part ids of the week, and `SOMETHING_ELSE`. */
  unclear: string[];
  /** Who engaged well, each with what made them stand out. */
  engaged: ReportPick[];
  /** Who seemed not to have done the readings. */
  notRead: string[];
  /** Who might need a hand, each with a word about them. */
  needsHand: ReportPick[];
  forLead: string;
};

export type CourseSessionReportDoc = {
  id: string;
  runId: string;
  groupId: string;
  /** `sessionKey(weekNumber, occurrence)`: "w03". */
  sessionKey: string;
  weekNumber: number;
  occurrence: number;
  /**
   * Who wrote it. Null once the writer's account is deleted: the report stays
   * for the lead and admins and records no writer.
   */
  writerUid: string | null;
  answers: SessionReportAnswers;
  /** Every uid the answers pick, sorted: how a person is found in reports. */
  aboutUids: string[];
  /** The week's parts as they read when the report was last sent. */
  parts: ReportPart[];
  /**
   * The facilitators whose place the writer took, when the writer took the
   * session's register in a facilitator's place: readers label the report
   * "covering for Josh". Empty for a facilitator's own report, and for every
   * report written before the field existed.
   */
  coveringFor: string[];
  /** When it was first sent. */
  sentAt: Date | null;
  /** When it was last sent. */
  updatedAt: Date | null;
  /**
   * True only for a report whose `sentAt` is stored as null: part one of a
   * report in two parts saved, part two not sent yet. Not sent, so no reader
   * counts or shows it (`isSentReport`). A report written before the field
   * could be null, which always carries its `sentAt`, is sent.
   */
  unsent: boolean;
  /** A report in two parts: its own answers. Null on a report of the eight questions. */
  twoPart: TwoPartRead | null;
  /** True while any mention is one for the committee. */
  forCommittee: boolean;
  /** Staff's, kept by every save of the writer's: see the header. */
  spokenTo: Record<string, SpokenTo>;
  committeeSettled: Record<string, CommitteeSettled>;
  followUp: FollowUp | null;
};

/** Whether a report is in: sent, never part one alone. */
export function isSentReport(report: Pick<CourseSessionReportDoc, "unsent">): boolean {
  return !report.unsent;
}

/**
 * The id of one writer's report on one session. CONSTRUCT-ONLY: every part is
 * also a field, and nothing parses the id (a run's and a group's ids already
 * hold `__`). A report whose writer's account was deleted moves to an
 * automatic id, so no uid of theirs is left in it.
 */
export function sessionReportId(runId: string, groupId: string, sessionKey: string, writerUid: string): string {
  return `${runId}__${groupId}__${sessionKey}__${writerUid}`;
}

/** Every uid the answers pick, once each, sorted. */
export function aboutUidsOf(answers: Pick<SessionReportAnswers, "engaged" | "notRead" | "needsHand">): string[] {
  const uids = new Set<string>();
  for (const pick of answers.engaged) uids.add(pick.uid);
  for (const uid of answers.notRead) uids.add(uid);
  for (const pick of answers.needsHand) uids.add(pick.uid);
  return [...uids].sort();
}

/**
 * Every uid a report in two parts is about, once each, sorted: everybody it
 * mentions, and everybody staff's two maps are keyed by (a mention the writer
 * has since taken out leaves staff's line, which a deletion must still find).
 */
export function twoPartAboutUids(
  mentions: readonly Pick<ReportMention, "uid">[],
  staff: { spokenTo?: Record<string, unknown>; committeeSettled?: Record<string, unknown> } = {},
): string[] {
  const uids = new Set<string>(mentions.map((mention) => mention.uid));
  for (const uid of Object.keys(staff.spokenTo ?? {})) if (isUid(uid)) uids.add(uid);
  for (const uid of Object.keys(staff.committeeSettled ?? {})) if (isUid(uid)) uids.add(uid);
  return [...uids].sort();
}

/** True while any mention is one for the committee. */
export function forCommitteeOf(mentions: readonly Pick<ReportMention, "committee">[]): boolean {
  return mentions.some((mention) => mention.committee);
}

/** The answers with one person taken out of every answer that picks them. */
export function answersWithout(answers: SessionReportAnswers, uid: string): SessionReportAnswers {
  return {
    ...answers,
    engaged: answers.engaged.filter((pick) => pick.uid !== uid),
    notRead: answers.notRead.filter((each) => each !== uid),
    needsHand: answers.needsHand.filter((pick) => pick.uid !== uid),
  };
}

type Raw = Record<string, unknown>;

function tsToDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) return value;
  const stamp = value as { toDate?: () => Date };
  return typeof stamp.toDate === "function" ? stamp.toDate() : null;
}

function text(value: unknown, limit: number): string {
  return typeof value === "string" ? value.slice(0, limit) : "";
}

/** A uid as stored: a non-empty string that names one document. */
function isUid(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 128 && !value.includes("/");
}

function uids(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const each of value) {
    if (out.length >= SESSION_REPORT_LIMITS.people) break;
    if (isUid(each) && !out.includes(each)) out.push(each);
  }
  return out;
}

function picks(value: unknown): ReportPick[] {
  if (!Array.isArray(value)) return [];
  const out: ReportPick[] = [];
  for (const each of value) {
    if (out.length >= SESSION_REPORT_LIMITS.people) break;
    if (!each || typeof each !== "object") continue;
    const uid = (each as Raw).uid;
    if (!isUid(uid) || out.some((pick) => pick.uid === uid)) continue;
    out.push({ uid, note: text((each as Raw).note, SESSION_REPORT_LIMITS.aboutOne) });
  }
  return out;
}

function partIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const each of value) {
    if (out.length > SESSION_REPORT_LIMITS.parts) break;
    if (typeof each === "string" && each && each.length <= 64 && !out.includes(each)) out.push(each);
  }
  return out;
}

function partsList(value: unknown): ReportPart[] {
  if (!Array.isArray(value)) return [];
  const out: ReportPart[] = [];
  for (const each of value) {
    if (out.length >= SESSION_REPORT_LIMITS.parts) break;
    if (!each || typeof each !== "object") continue;
    const id = (each as Raw).id;
    if (typeof id !== "string" || !id || out.some((part) => part.id === id)) continue;
    out.push({ id, title: text((each as Raw).title, SESSION_REPORT_LIMITS.partTitle) });
  }
  return out;
}

/** The answers as stored, read leniently: whatever cannot be trusted is left out. */
export function normalizeReportAnswers(value: unknown): SessionReportAnswers {
  const raw = value && typeof value === "object" && !Array.isArray(value) ? (value as Raw) : {};
  const how = raw.how;
  return {
    how: typeof how === "number" && Number.isInteger(how) && how >= 1 && how <= HOW_TOP ? how : null,
    wentWell: text(raw.wentWell, SESSION_REPORT_LIMITS.text),
    didnt: text(raw.didnt, SESSION_REPORT_LIMITS.text),
    unclear: partIds(raw.unclear),
    engaged: picks(raw.engaged),
    notRead: uids(raw.notRead),
    needsHand: picks(raw.needsHand),
    forLead: text(raw.forLead, SESSION_REPORT_LIMITS.text),
  };
}

/** The mentions as stored, read leniently: one entry a person, each with at least one choice. */
export function normalizeMentions(value: unknown): ReportMention[] {
  if (!Array.isArray(value)) return [];
  const out: ReportMention[] = [];
  for (const each of value) {
    if (out.length >= SESSION_REPORT_LIMITS.people) break;
    if (!each || typeof each !== "object") continue;
    const raw = each as Raw;
    if (!isUid(raw.uid) || out.some((mention) => mention.uid === raw.uid)) continue;
    const mention = {
      uid: raw.uid,
      notRead: raw.notRead === true,
      stoodOut: raw.stoodOut === true,
      committee: raw.committee === true,
      note: text(raw.note, SESSION_REPORT_LIMITS.aboutOne),
    };
    if (mention.notRead || mention.stoodOut || mention.committee) out.push(mention);
  }
  return out;
}

/** A report in two parts' own answers as stored, read leniently. */
export function normalizeTwoPartAnswers(value: unknown): TwoPartAnswers {
  const raw = value && typeof value === "object" && !Array.isArray(value) ? (value as Raw) : {};
  const howWord = HOW_WORDS.find((word) => word === raw.howWord) ?? null;
  const wantsHand = typeof raw.wantsHand === "boolean" ? raw.wantsHand : null;
  return {
    howWord,
    wantsHand,
    handNote: wantsHand === true ? text(raw.handNote, SESSION_REPORT_LIMITS.handNote) : "",
    mentions: normalizeMentions(raw.mentions),
  };
}

/** A map of staff's lines, keyed by uid, read leniently. */
function staffMap<T>(value: unknown, each: (raw: Raw) => T | null): Record<string, T> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: Record<string, T> = {};
  for (const [uid, raw] of Object.entries(value as Raw)) {
    if (!isUid(uid) || !raw || typeof raw !== "object") continue;
    const read = each(raw as Raw);
    if (read) out[uid] = read;
  }
  return out;
}

function spokenToMap(value: unknown): Record<string, SpokenTo> {
  return staffMap(value, (raw) => ({ byUid: isUid(raw.byUid) ? raw.byUid : null, at: tsToDate(raw.at) }));
}

function committeeSettledMap(value: unknown): Record<string, CommitteeSettled> {
  return staffMap(value, (raw) =>
    raw.how === "flag" || raw.how === "not-now" ? { byUid: isUid(raw.byUid) ? raw.byUid : null, at: tsToDate(raw.at), how: raw.how } : null,
  );
}

function followUpOf(value: unknown): FollowUp | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Raw;
  return { doneByUid: isUid(raw.doneByUid) ? raw.doneByUid : null, doneAt: tsToDate(raw.doneAt) };
}

/**
 * A stored report, or null for a row that cannot say which run, group and
 * session it is about. A null row is shown to nobody, the safe direction for
 * a row nobody can place.
 */
export function normalizeSessionReport(id: string, data: Raw): CourseSessionReportDoc | null {
  const runId = typeof data.runId === "string" ? data.runId : "";
  const groupId = typeof data.groupId === "string" ? data.groupId : "";
  const sessionKey = typeof data.sessionKey === "string" ? data.sessionKey : "";
  const weekNumber = typeof data.weekNumber === "number" && Number.isInteger(data.weekNumber) ? data.weekNumber : 0;
  if (!runId || !groupId || !sessionKey || weekNumber < 1) return null;
  const occurrence =
    typeof data.occurrence === "number" && Number.isInteger(data.occurrence) && data.occurrence >= 1 ? data.occurrence : 1;
  const answers = normalizeReportAnswers(data.answers);
  const twoPart: TwoPartRead | null =
    data.kind === TWO_PART_REPORT ? { ...normalizeTwoPartAnswers(data.answers), mentionsSavedAt: tsToDate(data.mentionsSavedAt) } : null;
  const spokenTo = spokenToMap(data.spokenTo);
  const committeeSettled = committeeSettledMap(data.committeeSettled);
  return {
    id,
    runId,
    groupId,
    sessionKey,
    weekNumber,
    occurrence,
    writerUid: isUid(data.writerUid) ? data.writerUid : null,
    answers,
    aboutUids: twoPart
      ? [...new Set([...aboutUidsOf(answers), ...twoPartAboutUids(twoPart.mentions, { spokenTo, committeeSettled })])].sort()
      : aboutUidsOf(answers),
    parts: partsList(data.parts),
    coveringFor: uids(data.coveringFor).slice(0, 5),
    sentAt: tsToDate(data.sentAt),
    updatedAt: tsToDate(data.updatedAt),
    unsent: data.sentAt === null,
    twoPart,
    forCommittee: twoPart ? forCommitteeOf(twoPart.mentions) : false,
    spokenTo,
    committeeSettled,
    followUp: followUpOf(data.followUp),
  };
}

/** A stored map, or an empty one for anything that is not a map. */
function mapOf(value: unknown): Raw {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Raw) : {};
}

/**
 * EVERY MEMBER OF STAFF NAMED INSIDE STAFF'S LINES on a report, once each,
 * sorted: who marked a talk (`spokenTo.{uid}.byUid`), who settled a
 * suggestion (`committeeSettled.{uid}.byUid`) and who followed up the hand
 * (`followUp.doneByUid`). Stored as `staffUids`, so an account deletion finds
 * them with one `array-contains`.
 */
export function staffUidsOf(lines: { spokenTo?: unknown; committeeSettled?: unknown; followUp?: unknown }): string[] {
  const uids = new Set<string>();
  for (const map of [lines.spokenTo, lines.committeeSettled]) {
    for (const line of Object.values(mapOf(map))) {
      const by = mapOf(line).byUid;
      if (isUid(by)) uids.add(by);
    }
  }
  const done = mapOf(lines.followUp).doneByUid;
  if (isUid(done)) uids.add(done);
  return [...uids].sort();
}

/** Whether a stored report holds any of staff's lines, or the array that finds their writers. */
function holdsStaffLines(data: Raw): boolean {
  return data.spokenTo !== undefined || data.committeeSettled !== undefined || data.followUp !== undefined || data.staffUids !== undefined;
}

/** The mentions a stored report in two parts holds. */
function storedMentions(data: Raw): ReportMention[] {
  return normalizeMentions(mapOf(data.answers).mentions);
}

/**
 * THE PATCH ONE STAFF LINE WRITES ON A STORED REPORT IN TWO PARTS, inside the
 * caller's transaction over the report it read: the map written whole with
 * the line set, or taken out when `line` is null, and with it `aboutUids` and
 * `staffUids` worked out again, so neither can be forgotten by a writer of
 * staff's lines. No uid is ever read as a dotted path.
 */
function staffLinePatch(data: Raw, next: { spokenTo?: Raw; committeeSettled?: Raw; followUp?: Raw | null }): Raw {
  const lines = {
    spokenTo: next.spokenTo ?? data.spokenTo,
    committeeSettled: next.committeeSettled ?? data.committeeSettled,
    followUp: next.followUp !== undefined ? next.followUp : data.followUp,
  };
  return {
    ...next,
    aboutUids: twoPartAboutUids(storedMentions(data), { spokenTo: mapOf(lines.spokenTo), committeeSettled: mapOf(lines.committeeSettled) }),
    staffUids: staffUidsOf(lines),
  };
}

/** The map with one person's line set, or taken out when `line` is null. */
function withLine(map: unknown, uid: string, line: Raw | null): Raw {
  const kept = Object.fromEntries(Object.entries(mapOf(map)).filter(([key]) => key !== uid));
  return line ? { ...kept, [uid]: line } : kept;
}

/** The lead's talk with `uid` marked on a report (`spokenTo.{uid}`), or taken off with null. */
export function spokenToPatch(data: Raw, uid: string, line: { byUid: string; at: Date } | null): Raw {
  return staffLinePatch(data, { spokenTo: withLine(data.spokenTo, uid, line) });
}

/** How an admin settled "One for the committee" about `uid` on a report (`committeeSettled.{uid}`), or taken off with null. */
export function committeeSettledPatch(data: Raw, uid: string, line: { byUid: string; at: Date; how: "flag" | "not-now" } | null): Raw {
  return staffLinePatch(data, { committeeSettled: withLine(data.committeeSettled, uid, line) });
}

/** Somebody followed up the hand the report's writer asked for (`followUp`), or taken off with null. */
export function followUpPatch(data: Raw, line: { doneByUid: string; doneAt: Date } | null): Raw {
  return staffLinePatch(data, { followUp: line ? { ...line } : null });
}

/**
 * WHAT AN ACCOUNT DELETION WRITES OVER A STORED REPORT to take one person out
 * of it, of either kind. The eight questions: the person out of every answer
 * that picks them, as always. A report in two parts: the person's mention
 * out, their lines in staff's two maps out, `forCommittee` and `staffUids`
 * worked out again. The staff named inside the other lines stay; a member of
 * staff's own account deletion takes them out of those
 * (`reportPatchWithoutStaff`). The maps are written whole, inside the
 * caller's transaction, so no uid is ever read as a dotted path.
 */
export function reportPatchWithout(data: Raw, uid: string): Raw {
  if (data.kind !== TWO_PART_REPORT) {
    const answers = answersWithout(normalizeReportAnswers(data.answers), uid);
    return { answers, aboutUids: aboutUidsOf(answers) };
  }
  const stored = mapOf(data.answers);
  const mentions = normalizeMentions(stored.mentions).filter((mention) => mention.uid !== uid);
  const spokenTo = withLine(data.spokenTo, uid, null);
  const committeeSettled = withLine(data.committeeSettled, uid, null);
  return {
    answers: { ...stored, mentions },
    aboutUids: twoPartAboutUids(mentions, { spokenTo, committeeSettled }),
    forCommittee: forCommitteeOf(mentions),
    ...(data.spokenTo !== undefined ? { spokenTo } : {}),
    ...(data.committeeSettled !== undefined ? { committeeSettled } : {}),
    ...(holdsStaffLines(data) ? { staffUids: staffUidsOf({ spokenTo, committeeSettled, followUp: data.followUp }) } : {}),
  };
}

/**
 * WHAT AN ACCOUNT DELETION WRITES OVER A STORED REPORT to take one MEMBER OF
 * STAFF out of staff's lines, as the tree clears who pressed elsewhere: each
 * `byUid` of theirs in `spokenTo` and `committeeSettled`, and `followUp`'s
 * `doneByUid`, made null, with the time and the `how` kept, so the line still
 * says it was done; and `staffUids` worked out again. The person a line is
 * about stays. The maps are written whole, inside the caller's transaction.
 */
export function reportPatchWithoutStaff(data: Raw, uid: string): Raw {
  const cleared = (map: unknown): Raw =>
    Object.fromEntries(Object.entries(mapOf(map)).map(([key, line]) => [key, mapOf(line).byUid === uid ? { ...mapOf(line), byUid: null } : line]));
  const spokenTo = cleared(data.spokenTo);
  const committeeSettled = cleared(data.committeeSettled);
  const followUp = data.followUp && mapOf(data.followUp).doneByUid === uid ? { ...mapOf(data.followUp), doneByUid: null } : data.followUp;
  return {
    ...(data.spokenTo !== undefined ? { spokenTo } : {}),
    ...(data.committeeSettled !== undefined ? { committeeSettled } : {}),
    ...(data.followUp !== undefined ? { followUp: followUp ?? null } : {}),
    staffUids: staffUidsOf({ spokenTo, committeeSettled, followUp }),
  };
}
