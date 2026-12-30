import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import type { TermRoles } from "@/lib/audience/load";
import { reasonsForViewer } from "@/lib/audience/resolve";
import { mayUse, programmeKey, scopeOf, seesReasonsByName, type Scope } from "@/lib/audience/scope";
import { parseTag } from "@/lib/audience/tags";
import { LEFT_OUT_REASONS, NO_NAME, PICKER_WORDS, leftOutWords, type LeftOutReason } from "@/lib/audience/words";
import { notAnsweredYetLine } from "@/lib/courses/facilitatorPageWords";
import { londonClockLabel, londonDayLabel } from "@/lib/courses/londonLabels";
import { settledOutOfByAsk } from "@/lib/courses/settledOutOf";
import { addDaysToKey, londonDateKey, londonWallClockToInstant } from "@/lib/courses/weekPlan";
import type { SessionUser } from "@/lib/firebase/session";
import {
  courseEnrolmentId,
  enrolmentHasLeft,
  normalizeCourseEnrolment,
  placementIsNamedTo,
  placementIsTold,
  placementWasNamedIn,
  type CourseEnrolmentDoc,
} from "@/lib/firestore/courseEnrolments";
import { normalizeCourseRun, type CourseRunDoc } from "@/lib/firestore/courses";
import {
  MESSAGE_SENDS_COLLECTION,
  normalizeMessageSend,
  type MessagePerson,
  type MessageSendDoc,
} from "@/lib/firestore/messageSends";
import { accountNamesOf, nameForViewer } from "@/lib/names/staffName";
import { listedSendOf } from "./sentSenders";
import {
  SENT_WORDS,
  logCountsWords,
  messageCountsWords,
  noAccountWords,
  sentModeWords,
  sentWindowWords,
} from "./words";
import type { MessageWriter } from "./writers";

/**
 * MESSAGES' SENT: what was sent, and who it reached, for the person reading.
 *
 * WHO READS IT: the people who write in Messages (`messageWriterOf`), and
 * each of them only the sends to people they may write to:
 *
 *  - AN ADMIN reads every send: every message written in Messages, and what
 *    the site's other senders sent, from the email log (`emailSends`).
 *  - A PROGRAMME'S LEAD OR A GROUP'S FACILITATOR reads a message written in
 *    Messages when every tag it was for, included or left out, is a
 *    programme or a group they run now (`maySeeSend`), so a message to people
 *    they run, whoever wrote it; and their own messages, held to the tags
 *    they may use now. Nothing of the email log: it is the admins' alone, and
 *    its rows carry no tags the table can ask about.
 *
 * WHAT IT SAYS. Each send's subject, when, who sent it, and who it reached,
 * by name, by the site's one rule for the person reading (`nameForViewer`:
 * the committee and admins see the full name, a facilitator the name people
 * go by). A message from Messages also says who was left out and why, from
 * the record its send kept (`messageSends`): person by person to an admin,
 * as counts to anybody else (`seesReasonsByName`), as See who does. The
 * email log records nobody it left out, so another sender's send says only
 * who it reached and what became of each email.
 *
 * NO ADDRESS LEAVES THIS FILE, and no account id: an address the log holds is
 * matched to an account to name it, and one no account holds is counted. A
 * person with no account (a guest, a walk-in) is a count.
 *
 * NOBODY ASKED TO ACCEPT THEIR GROUP IS NAMED TO A READER WHO IS NOT STAFF OF
 * THE COURSE until they accept it (`placementIsNamedTo`), as the group's tag
 * in the picker never names them (`src/lib/audience/load.ts`). A message to a
 * group reaches them, and its record keeps them by account like everybody,
 * so for anybody but an admin or the course's lead Sent reads, at the moment
 * of reading, the seats behind a record that was for a group
 * (`unnamedBySend`): somebody still asked is left out of the names and
 * counted in the group's own line ("1 more has been asked and hasn’t answered
 * yet.", `notAnsweredYetLine`); somebody who never accepted and has since
 * declined, left or been taken off, or who accepted another group only after leaving the one
 * the message was for (`placementWasNamedIn`), is neither named nor counted.
 * Once they accept, the same send names them.
 *
 * TWO WEEKS AT A TIME, in London days, the newest first (`sentWindowOf`).
 * The email log is read a window at a time up to a ceiling, and the page
 * says so when a window holds more than that.
 *
 * Every read is one range on one field, or documents by id, so none needs a
 * declared index.
 */

/** Days of sends one page of Sent shows. */
export const SENT_WINDOW_DAYS = 14;

/** The most records from Messages one window reads: more than ten a day per audience can make. */
export const MAX_SENT_RECORDS = 300;

/** The most rows of the email log one window reads. Over it the page says some may be missing. */
export const MAX_LOG_ROWS = 3000;

/**
 * Rows of the log that make one send: the same kind, surface, sender, subject
 * and reference, each within this long of the one before. A send's emails go
 * out in one request, or a job's over its ticks; the same words to the same
 * people later are another send.
 */
export const SEND_GAP_MS = 30 * 60 * 1000;

// ---------------------------------------------------------------------------
// The window
// ---------------------------------------------------------------------------

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

export type SentWindow = {
  /** The window's first and last London days, "YYYY-MM-DD". */
  firstDay: string;
  lastDay: string;
  /** From the start of its first day to the start of the day after its last, in London. */
  start: Date;
  end: Date;
  /** The last day of the window before, and of the one after, or null when this one ends today. */
  earlier: string;
  later: string | null;
};

/** A real calendar day as "YYYY-MM-DD", or false. */
function isDay(key: string): boolean {
  if (!DATE_KEY.test(key)) return false;
  const at = new Date(`${key}T12:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === key;
}

/**
 * The two weeks Sent shows: ending today, or ending on the day asked for
 * (`?until=`) when that is a real day before today. Anything else is today.
 */
export function sentWindowOf(asked: unknown, now: Date): SentWindow {
  const today = londonDateKey(now);
  const lastDay = typeof asked === "string" && isDay(asked) && asked < today ? asked : today;
  const firstDay = addDaysToKey(lastDay, -(SENT_WINDOW_DAYS - 1));
  const after = addDaysToKey(lastDay, SENT_WINDOW_DAYS);
  return {
    firstDay,
    lastDay,
    start: londonWallClockToInstant(firstDay, "00:00"),
    end: londonWallClockToInstant(addDaysToKey(lastDay, 1), "00:00"),
    earlier: addDaysToKey(lastDay, -SENT_WINDOW_DAYS),
    later: lastDay === today ? null : after < today ? after : today,
  };
}

/** Sent, ending on a day: no address for the window that ends today. */
export function sentHref(lastDay: string | null, now: Date): string {
  if (lastDay === null || lastDay >= londonDateKey(now)) return "/messages/sent";
  return `/messages/sent?until=${encodeURIComponent(lastDay)}`;
}

/** "Sun 1 Nov", for a London day. Noon UTC is the same day in London whatever the season. */
const dayWords = (key: string) => londonDayLabel(new Date(`${key}T12:00:00Z`));

// ---------------------------------------------------------------------------
// What reaches the page
// ---------------------------------------------------------------------------

/** One person a send reached, or meant to: a name, never an address or an id. */
export type SentPersonView = {
  name: string;
  you: boolean;
  emailed: boolean;
  /** For an admin, what became of them when they were not emailed; null otherwise. */
  why: string | null;
};

export type SentSendView = {
  /** For the list's own keys: a record's id, or the log send's place in the list. */
  key: string;
  /** "messages" for one written in Messages, "log" for another sender's from the email log. */
  source: "messages" | "log";
  subject: string;
  /** The instant, for the <time> element, and the words for it: "Wed 18 Nov, 3pm". */
  at: string | null;
  when: string;
  /** Who sent it: a name, "you", or the site. */
  from: string;
  /** What it was: "Programme notice", "Room notice", "Newsletter". */
  what: string;
  /** Whether it went whatever its people's settings say: a notice. */
  notice: boolean;
  /** A message's tags, as the writer chose them; none for another sender's. */
  tags: { label: string; sign: "include" | "exclude" }[];
  counts: string;
  /** A message whose record never settled. */
  cutOff: boolean;
  posted: boolean;
  /** Everybody with an account, by name. */
  people: SentPersonView[];
  /** Everybody with no account, counted: "2 people with no account". */
  noAccount: string | null;
  /**
   * For a reader who is not staff of the course, the people it reached who
   * were asked to accept their group and have not answered, counted and never
   * named: "1 more has been asked and hasn’t answered yet.". Null otherwise.
   */
  notAnsweredYet: string | null;
  /** Who was left out, by why: a message's, from its record. */
  reasons: { why: string; count: number }[];
};

export type SentView = {
  /** Whether the reader sees every send (an admin), or those to the people they run. */
  everything: boolean;
  window: { words: string; earlierHref: string; laterHref: string | null };
  sends: SentSendView[];
  /** The email log held more rows in the window than were read. */
  capped: boolean;
};

// ---------------------------------------------------------------------------
// Who may read a record
// ---------------------------------------------------------------------------

/** The tags that are about running a programme: a programme's own, and a group's. */
const RUN_KINDS = new Set(["programme", "group"]);

/**
 * May this reader read this message? An admin, any. Anybody else:
 *
 *  - ANOTHER WRITER'S message only when every tag, included or left out, is a
 *    programme or a group the reader runs: a message to the people they run.
 *    The picker lets an SU-recognised lead or facilitator use more than that
 *    (an event's people, the committee, the admins, a person by name), and a
 *    message to those people is not to anybody they run, so it is not theirs
 *    to read, whoever is in it. A message that also names one of those, to
 *    leave somebody out, is not either: who an admin chose to leave out of a
 *    group is not the group's.
 *  - THEIR OWN message when every tag in it is one they may use now, as the
 *    send asked of every tag. Somebody who has since lost a tag has lost the
 *    messages that used it.
 */
export function maySeeSend(scope: Scope, record: Pick<MessageSendDoc, "tags"> & { writerUid?: string }, readerUid?: string): boolean {
  if (scope.admin) return true;
  if (record.tags.length === 0) return false;
  const own = typeof readerUid === "string" && readerUid !== "" && record.writerUid === readerUid;
  return record.tags.every((each) => {
    const tag = parseTag(each.id);
    if (tag === null || !mayUse(scope, tag)) return false;
    return own || RUN_KINDS.has(tag.kind);
  });
}

// ---------------------------------------------------------------------------
// The email log's sends
// ---------------------------------------------------------------------------

/** One row of the email log, as Sent reads it. */
export type LogRow = {
  kind: string;
  surface: string | null;
  actorUid: string | null;
  referenceId: string | null;
  subject: string;
  /** The address it went to: matched to an account here, and never handed on. */
  to: string;
  status: string;
  sentAt: Date;
};

/** One send of another sender's, made of the log's rows. */
export type LogSend = {
  label: string;
  byPerson: boolean;
  /** A notice, or the room notice's own older kind: it went whatever its people's settings say. */
  notice: boolean;
  actorUid: string | null;
  subject: string;
  at: Date;
  rows: LogRow[];
};

/**
 * The log's rows as sends, the newest first: only the kinds Sent lists
 * (`./sentSenders.ts`), and one send for the rows of one kind, surface,
 * sender, reference and subject that went out within `SEND_GAP_MS` of each
 * other. Pure.
 */
export function groupLogSends(rows: readonly LogRow[]): LogSend[] {
  const listed = rows
    .flatMap((row) => {
      const what = listedSendOf(row.kind, row.surface);
      return what ? [{ row, what }] : [];
    })
    .sort((a, b) => a.row.sentAt.getTime() - b.row.sentAt.getTime());
  const open = new Map<string, { send: LogSend; lastAt: number }>();
  const out: LogSend[] = [];
  for (const { row, what } of listed) {
    const key = JSON.stringify([row.kind, row.surface ?? "", row.actorUid ?? "", row.referenceId ?? "", row.subject]);
    const at = row.sentAt.getTime();
    const current = open.get(key);
    if (current && at - current.lastAt <= SEND_GAP_MS) {
      current.send.rows.push(row);
      current.lastAt = at;
      continue;
    }
    const send: LogSend = {
      label: what.label,
      byPerson: what.byPerson,
      notice: row.kind === "notice" || row.kind === "course-notice",
      actorUid: row.actorUid,
      subject: row.subject,
      at: row.sentAt,
      rows: [row],
    };
    open.set(key, { send, lastAt: at });
    out.push(send);
  }
  return out.sort((a, b) => b.at.getTime() - a.at.getTime());
}

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

function dateOf(value: unknown): Date | null {
  if (value instanceof Date) return value;
  const stamp = value as { toDate?: () => Date } | null;
  return stamp && typeof stamp.toDate === "function" ? stamp.toDate() : null;
}

function logRowOf(data: Record<string, unknown>): LogRow | null {
  const sentAt = dateOf(data.sentAt);
  if (!sentAt) return null;
  return {
    kind: text(data.kind) || "unknown",
    surface: text(data.surface) || null,
    actorUid: text(data.actorUid) || null,
    referenceId: text(data.referenceId) || null,
    subject: typeof data.subject === "string" ? data.subject : "",
    to: text(data.to).toLowerCase(),
    status: text(data.status) || "sent",
    sentAt,
  };
}

// ---------------------------------------------------------------------------
// Names
// ---------------------------------------------------------------------------

type Accounts = Map<string, Record<string, unknown>>;

/** The accounts of these uids, 300 at a time. */
async function readAccounts(db: Firestore, uids: Iterable<string>): Promise<Accounts> {
  const wanted = [...new Set(uids)].filter((uid) => uid && !uid.includes("/"));
  const out: Accounts = new Map();
  for (let at = 0; at < wanted.length; at += 300) {
    const snaps = await db.getAll(...wanted.slice(at, at + 300).map((uid) => db.collection("users").doc(uid)));
    for (const snap of snaps) if (snap.exists) out.set(snap.id, (snap.data() ?? {}) as Record<string, unknown>);
  }
  return out;
}

/** Every account, for an admin, whose log names people by address. */
async function readEveryAccount(db: Firestore): Promise<Accounts> {
  const snap = await db.collection("users").get();
  const out: Accounts = new Map();
  for (const doc of snap.docs) out.set(doc.id, (doc.data() ?? {}) as Record<string, unknown>);
  return out;
}

/** Each address an account holds, lower-cased, to its uid: its own address first, then a university one. */
function accountsByAddress(accounts: Accounts): Map<string, string> {
  const out = new Map<string, string>();
  for (const [uid, data] of accounts) {
    const own = text(data.email).toLowerCase();
    if (own && !out.has(own)) out.set(own, uid);
  }
  for (const [uid, data] of accounts) {
    const profile = (data.profile ?? {}) as Record<string, unknown>;
    const university = text(profile.universityEmail).toLowerCase();
    if (university && !out.has(university)) out.set(university, uid);
  }
  return out;
}

type Reader = {
  viewer: SessionUser;
  scope: Scope;
  accounts: Accounts;
};

/** The name this reader sees for an account: the site's one rule, or that it has gone. */
function nameOf(reader: Reader, uid: string): string {
  const data = reader.accounts.get(uid);
  return data ? nameForViewer(reader.viewer, accountNamesOf(data), NO_NAME) : SENT_WORDS.gone;
}

const byName = (a: SentPersonView, b: SentPersonView) => a.name.localeCompare(b.name, "en-GB");

const whenWords = (at: Date) => `${londonDayLabel(at)}, ${londonClockLabel(at)}`;

// ---------------------------------------------------------------------------
// Who a send reached that this reader is not named
// ---------------------------------------------------------------------------

/** Of one send's people: who this reader is not named, and how many of them are still asked. */
type Unnamed = { uids: Set<string>; asked: number };

/**
 * One seat on the run of a group a message was for, as this reader (not staff
 * of the course) reads its owner: named, still asked (counted, never named),
 * or neither (asked, never accepted and since gone; or accepted another group
 * only after leaving the one the message was for). A seat that is not a
 * learner's says nothing of its owner here.
 *
 * A LEARNER'S SEAT ALWAYS GOES THROUGH THE NAMING RULE, told or not: taking
 * somebody off deletes the told stamp and keeps the day to answer by of
 * somebody asked who never accepted (the remove route), so such a seat is
 * untold now and still unnamed. It is counted only while it is told and on
 * the run; taken off, declined or left, it is neither named nor counted. An
 * untold seat never asked is named by the rule as it always was.
 */
function seatToReader(seat: CourseEnrolmentDoc, groups: ReadonlySet<string>, left: LeftFacts): "named" | "asked" | "unnamed" {
  if (seat.role !== "learner") return "named";
  if (!placementIsNamedTo(seat, { staff: false })) {
    return placementIsTold(seat) && !enrolmentHasLeft(seat.status) ? "asked" : "unnamed";
  }
  if (seat.groupId && groups.has(seat.groupId)) return "named";
  const settledOutOf = left.settledOutOf.get(seat.uid) ?? null;
  const run = left.runs.get(seat.runId) ?? null;
  return [...groups].some((groupId) => placementWasNamedIn(seat, groupId, settledOutOf, run)) ? "named" : "unnamed";
}

/**
 * What "named in a group they have left" reads beyond the seat (`placementWasNamedIn`): the group a move to the group
 * they asked for took each person out of (`settledOutOfByAsk`), and each run, which dates the week a record of groups
 * by week says they left.
 */
type LeftFacts = { settledOutOf: Map<string, string>; runs: Map<string, CourseRunDoc> };

/**
 * For each record that was for a group whose course this reader does not
 * lead, the people it reached they are not named (`seatToReader`), read from
 * the seats at their ids, 300 at a time. An admin is named everybody and
 * reads nothing here; so is the course's lead on their own course. Only for
 * a seat that accepted a group after being asked and is in none of the groups
 * a record was for, the asks behind its acceptance and its run are read too.
 */
async function unnamedBySend(db: Firestore, roles: TermRoles, records: readonly MessageSendDoc[]): Promise<Map<string, Unnamed>> {
  const runOfGroup = new Map<string, string>();
  for (const run of roles.runs) {
    const leads = roles.form !== null && roles.leads.includes(programmeKey(roles.form.round.id, run.programmeId));
    if (!leads) for (const group of run.groups) runOfGroup.set(group.id, run.runId);
  }
  // Per record: the groups it was for, by run, on runs this reader does not lead.
  const groupsOf = new Map<string, Map<string, Set<string>>>();
  const wanted = new Set<string>();
  for (const record of records) {
    const byRun = new Map<string, Set<string>>();
    for (const each of record.tags) {
      const tag = parseTag(each.id);
      const runId = each.sign === "include" && tag?.kind === "group" ? runOfGroup.get(tag.groupId) : undefined;
      if (!runId || tag?.kind !== "group") continue;
      byRun.set(runId, (byRun.get(runId) ?? new Set<string>()).add(tag.groupId));
    }
    if (byRun.size === 0) continue;
    groupsOf.set(record.id, byRun);
    for (const runId of byRun.keys()) {
      for (const person of record.people) if (person.uid && !person.uid.includes("/")) wanted.add(courseEnrolmentId(runId, person.uid));
    }
  }
  const seats = new Map<string, CourseEnrolmentDoc>();
  const ids = [...wanted];
  for (let at = 0; at < ids.length; at += 300) {
    const snaps = await db.getAll(...ids.slice(at, at + 300).map((id) => db.collection("courseEnrolments").doc(id)));
    for (const snap of snaps) {
      if (!snap.exists) continue;
      const seat = normalizeCourseEnrolment(snap.id, snap.data() ?? {});
      // Held to the id it lives at.
      if (seat.uid && seat.runId && snap.id === courseEnrolmentId(seat.runId, seat.uid)) seats.set(snap.id, seat);
    }
  }
  // Somebody asked who accepted a group, in none of the groups a record was for on their run: whether they were named
  // in one of those reads the asks behind the acceptance and the run.
  const taggedOn = new Map<string, Set<string>>();
  for (const byRun of groupsOf.values()) {
    for (const [runId, groups] of byRun) for (const groupId of groups) taggedOn.set(runId, (taggedOn.get(runId) ?? new Set<string>()).add(groupId));
  }
  const elsewhere = [...seats.values()].filter(
    (seat) =>
      seat.role === "learner" &&
      seat.groupReplyBy !== undefined &&
      seat.groupAcceptedGroupId !== undefined &&
      !(seat.groupId && taggedOn.get(seat.runId)?.has(seat.groupId)),
  );
  const left: LeftFacts = { settledOutOf: new Map(), runs: new Map() };
  if (elsewhere.length > 0) {
    const runIds = [...new Set(elsewhere.map((seat) => seat.runId))];
    const [settledOutOf, runSnaps] = await Promise.all([
      settledOutOfByAsk(db, elsewhere),
      db.getAll(...runIds.map((runId) => db.collection("courseRuns").doc(runId))),
    ]);
    left.settledOutOf = settledOutOf;
    for (const snap of runSnaps) if (snap.exists) left.runs.set(snap.id, normalizeCourseRun(snap.id, snap.data() ?? {}));
  }
  const out = new Map<string, Unnamed>();
  for (const [recordId, byRun] of groupsOf) {
    const record = records.find((each) => each.id === recordId);
    if (!record) continue;
    const unnamed: Unnamed = { uids: new Set(), asked: 0 };
    for (const person of record.people) {
      if (!person.uid || unnamed.uids.has(person.uid)) continue;
      const answers = [...byRun].map(([runId, groups]) => {
        const seat = seats.get(courseEnrolmentId(runId, person.uid as string));
        return seat ? seatToReader(seat, groups, left) : "named";
      });
      if (answers.every((answer) => answer === "named")) continue;
      unnamed.uids.add(person.uid);
      if (answers.includes("asked")) unnamed.asked += 1;
    }
    out.set(recordId, unnamed);
  }
  return out;
}

// ---------------------------------------------------------------------------
// A message from Messages
// ---------------------------------------------------------------------------

const LEFT_OUT = new Set<string>(LEFT_OUT_REASONS);

/** What became of one person a message was for, for an admin: null when they were emailed. */
function whyOf(person: MessagePerson, record: MessageSendDoc): string | null {
  if (person.leftOut !== null) {
    return LEFT_OUT.has(person.leftOut) ? leftOutWords(person.leftOut as LeftOutReason, record.row ?? "courses") : SENT_WORDS.notEmailed;
  }
  switch (person.outcome) {
    case "sent":
      return null;
    case "held":
      return SENT_WORDS.held;
    case "suppressed":
      return SENT_WORDS.suppressed;
    case "failed":
      return SENT_WORDS.failed;
    default:
      return SENT_WORDS.unknown;
  }
}

function messageView(reader: Reader, record: MessageSendDoc, unnamed: Unnamed | undefined): SentSendView {
  const reasonsByName = seesReasonsByName(reader.scope);
  const people: SentPersonView[] = [];
  let noAccount = 0;
  for (const person of record.people) {
    if (person.uid === null) {
      noAccount += 1;
      continue;
    }
    // Somebody this reader is not named: counted in the line below, or not at all (`unnamedBySend`).
    if (unnamed?.uids.has(person.uid)) continue;
    const emailed = person.leftOut === null && person.outcome === "sent";
    people.push({
      name: nameOf(reader, person.uid),
      you: person.uid === reader.viewer.uid,
      emailed,
      why: reasonsByName && !emailed ? whyOf(person, record) : null,
    });
  }
  // As counts, and for anybody but an admin a bounced address is counted with
  // no address, as the picker's own count reads (`reasonsForViewer`).
  const reasons = reasonsForViewer(
    reader.scope,
    LEFT_OUT_REASONS.map((reason) => ({ reason, count: record.people.filter((person) => person.leftOut === reason).length })),
  ).map((each) => ({ why: leftOutWords(each.reason, record.row ?? "courses"), count: each.count }));
  // The do-not-email list at the moment of sending, likewise: an admin reads
  // it, anybody else reads it as an email that could not be sent.
  const counts = reasonsByName
    ? record.counts
    : { ...record.counts, suppressed: 0, failed: record.counts.failed + record.counts.suppressed };
  const tags = record.tags.map((each) => {
    const tag = parseTag(each.id);
    // A person is named for the reader, as everybody else in the send is.
    const label = tag?.kind === "person" ? nameOf(reader, tag.uid) : each.label || PICKER_WORDS.goneTag;
    return { label, sign: each.sign };
  });
  const at = record.sentAt;
  return {
    key: `m:${record.id}`,
    source: "messages",
    subject: record.subject,
    at: at ? at.toISOString() : null,
    when: at ? whenWords(at) : "",
    from: record.writerUid === reader.viewer.uid ? SENT_WORDS.you : nameOf(reader, record.writerUid),
    what: sentModeWords(record.mode, record.row),
    notice: record.mode === "notice",
    tags,
    counts: messageCountsWords(counts, record.settled),
    cutOff: !record.settled,
    posted: record.postedUpdateId !== null,
    people: people.sort(byName),
    noAccount: noAccount > 0 ? noAccountWords(noAccount) : null,
    notAnsweredYet: notAnsweredYetLine(unnamed?.asked ?? 0) || null,
    reasons,
  };
}

// ---------------------------------------------------------------------------
// Another sender's send, from the email log
// ---------------------------------------------------------------------------

/** One email's outcome, best first: told on any address is told. */
const OUTCOME_ORDER = ["sent", "bounced", "held", "suppressed"] as const;
type LogOutcome = (typeof OUTCOME_ORDER)[number];

function logOutcomeOf(status: string): LogOutcome {
  if (status === "bounced" || status === "complained") return "bounced";
  if (status === "held" || status === "suppressed") return status;
  return "sent";
}

const LOG_WHY: Record<Exclude<LogOutcome, "sent">, string> = {
  bounced: SENT_WORDS.bounced,
  held: SENT_WORDS.held,
  suppressed: SENT_WORDS.suppressed,
};

function logView(reader: Reader, send: LogSend, index: number, byAddress: ReadonlyMap<string, string>): SentSendView {
  const accounts = new Map<string, LogOutcome>();
  const others = new Map<string, LogOutcome>();
  const better = (a: LogOutcome | undefined, b: LogOutcome) =>
    a === undefined || OUTCOME_ORDER.indexOf(b) < OUTCOME_ORDER.indexOf(a) ? b : a;
  for (const row of send.rows) {
    const outcome = logOutcomeOf(row.status);
    const uid = byAddress.get(row.to);
    if (uid) accounts.set(uid, better(accounts.get(uid), outcome));
    else if (row.to) others.set(row.to, better(others.get(row.to), outcome));
  }
  const people = [...accounts.entries()].map(([uid, outcome]) => ({
    name: nameOf(reader, uid),
    you: uid === reader.viewer.uid,
    emailed: outcome === "sent",
    why: outcome === "sent" ? null : LOG_WHY[outcome],
  }));
  const all = [...accounts.values(), ...others.values()];
  const tally = (outcome: LogOutcome) => all.filter((each) => each === outcome).length;
  const from =
    send.byPerson && send.actorUid && reader.accounts.has(send.actorUid)
      ? send.actorUid === reader.viewer.uid
        ? SENT_WORDS.you
        : nameOf(reader, send.actorUid)
      : SENT_WORDS.site;
  return {
    key: `l:${index}`,
    source: "log",
    subject: send.subject,
    at: send.at.toISOString(),
    when: whenWords(send.at),
    from,
    what: send.label,
    notice: send.notice,
    tags: [],
    counts: logCountsWords({ emailed: tally("sent"), bounced: tally("bounced"), held: tally("held"), suppressed: tally("suppressed") }),
    cutOff: false,
    posted: false,
    people: people.sort(byName),
    noAccount: others.size > 0 ? noAccountWords(others.size) : null,
    notAnsweredYet: null,
    reasons: [],
  };
}

// ---------------------------------------------------------------------------
// The page's read
// ---------------------------------------------------------------------------

/**
 * Sent, for one writer, over one window. `writer` is `messageWriterOf`'s
 * answer for the same session, so the page, the tags and who may read what
 * are worked out from the one read of the term.
 */
export async function loadSent(db: Firestore, viewer: SessionUser, writer: MessageWriter, window: SentWindow, now: Date): Promise<SentView> {
  const scope = scopeOf(viewer, { leads: writer.roles.leads, groups: writer.roles.tagGroups });
  const view = (sends: SentSendView[], capped: boolean): SentView => ({
    everything: scope?.admin === true,
    window: {
      words: sentWindowWords(dayWords(window.firstDay), dayWords(window.lastDay)),
      earlierHref: sentHref(window.earlier, now),
      laterHref: window.later === null ? null : sentHref(window.later, now),
    },
    sends,
    capped,
  });
  if (!scope) return view([], false);

  // The newest first, each one range on one field ordered by that field, so
  // no index is declared. The email log is the admins' alone, and read only
  // for an admin.
  const [recordSnap, logSnap] = await Promise.all([
    db
      .collection(MESSAGE_SENDS_COLLECTION)
      .where("sentAt", ">=", window.start)
      .where("sentAt", "<", window.end)
      .orderBy("sentAt", "desc")
      .limit(MAX_SENT_RECORDS)
      .get(),
    scope.admin
      ? db
          .collection("emailSends")
          .where("sentAt", ">=", window.start)
          .where("sentAt", "<", window.end)
          .orderBy("sentAt", "desc")
          .limit(MAX_LOG_ROWS)
          .get()
      : Promise.resolve(null),
  ]);

  const records = recordSnap.docs
    .map((doc) => normalizeMessageSend(doc.id, (doc.data() ?? {}) as Record<string, unknown>))
    .filter((record): record is MessageSendDoc => record !== null && maySeeSend(scope, record, viewer.uid));
  const logSends = logSnap
    ? groupLogSends(
        logSnap.docs.map((doc) => logRowOf((doc.data() ?? {}) as Record<string, unknown>)).filter((row): row is LogRow => row !== null),
      )
    : [];

  // Every name on the page, read once: an admin's every account (the log
  // names people by address), anybody else's the accounts their sends name.
  const accounts = scope.admin
    ? await readEveryAccount(db)
    : await readAccounts(
        db,
        records.flatMap((record) => [
          record.writerUid,
          ...record.people.flatMap((person) => (person.uid ? [person.uid] : [])),
          ...record.tags.flatMap((each) => {
            const tag = parseTag(each.id);
            return tag?.kind === "person" ? [tag.uid] : [];
          }),
        ]),
      );
  const reader: Reader = { viewer, scope, accounts };
  const byAddress = scope.admin ? accountsByAddress(accounts) : new Map<string, string>();
  // Who each record reached that this reader is not named: nobody, for an admin.
  const unnamed = scope.admin ? new Map<string, Unnamed>() : await unnamedBySend(db, writer.roles, records);

  const sends = [
    ...records.map((record) => messageView(reader, record, unnamed.get(record.id))),
    ...logSends.map((send, index) => logView(reader, send, index, byAddress)),
  ].sort((a, b) => (b.at ?? "").localeCompare(a.at ?? ""));
  return view(sends, logSnap !== null && logSnap.docs.length >= MAX_LOG_ROWS);
}
