import type { AttendancePayload, AttendanceSession } from "@/app/api/courses/groups/[groupId]/attendance/route";
import { isRowForWeek } from "@/lib/courses/groupsByWeek";
import { cameBy, type AttendanceStatus, type LateBy } from "@/lib/firestore/courseAttendance";
import { answerOf, storedOf, type LineAnswer, type LineNow, type StoredLine } from "@/lib/courses/registerLine/answers";
import { answerWords } from "@/lib/courses/registerLine/words";
import type { LineChoice } from "@/lib/courses/registerCorrection/pageWords";
import type { ResendOffered } from "@/lib/courses/nextWeekEmail";
import { own } from "@/lib/applications/keys";
import { lineReading } from "@/lib/courses/registerLine/reading";
import { placeLine } from "@/lib/courses/registerCover/pageWords";
import { firstWordOf } from "@/lib/courses/registerCover/pageModel";
import {
  COUNTED_AS_HERE,
  SAID_SO_BEFOREHAND,
  lateLineWords,
  keptLinesWords,
  placeElsewhereLineWords,
  swappingInWords,
  takingInPlaceWords,
  toldUsWords,
  wentInsteadWords,
} from "./words";

/**
 * THE REGISTER ON AN INTAKE'S COURSE, AS ITS PAGE DRAWS IT: one session, a
 * line a person, two buttons a line. Pure: everything here is read off the
 * register's GET (`GET /api/courses/groups/[groupId]/attendance`) and nothing
 * is decided that the GET answers. Who may set a line is the line route's;
 * a refused press shows the route's own sentence. What a line reads as is
 * the line module's own table (`lineReading`, `answerOf`, `storedOf` in
 * `src/lib/courses/registerLine/`), the one the route asks.
 *
 * THE LINES OF ONE SESSION, in the GET's row order (name-sorted):
 *  - `running`: somebody the GET counts as here because they run the
 *    session (`running`), with no mark that says otherwise: "Running it"
 *    while it runs, "Ran it" once it has ended, and "Counted as here".
 *  - `due`: a row due at this session (a row of this week, joined by then),
 *    with its answer, set or counted.
 *  - `away`: somebody of the group with a place at another session this week
 *    (`elsewhere`): "Has a place at {group} on {day}". Never a line to set:
 *    "Everyone else is here" leaves it and Finish does not wait for it. The
 *    person taking the register may still mark them as having come, which
 *    the route asks about first.
 *  - `went`: the same, once that session's register records them as having
 *    come there: "Went to {group} instead". The route refuses every answer.
 */

export type RegisterData = AttendancePayload;

/** Which kind a line is (see the module header). */
export type LineKind = "running" | "due" | "away" | "went";

export type RegisterLineView = {
  uid: string;
  name: string;
  kind: LineKind;
  /** The answer the line reads as, set or counted; null while it is not set. */
  answer: LineAnswer | null;
  /** A line with no mark that counts as set: they said they are joining online, or they run the session. */
  counted: "said-online" | "running" | null;
  /** A mark is stored on the line, so it can be cleared. */
  marked: boolean;
  /** How late, beside Late. */
  lateBy: LateBy | null;
  /** The line's stamp as the GET sent it: what a save of this line sends back. */
  seen: string | null;
  /** What the line says under the name, in order (the note apart). */
  sub: string[];
  /** The note on the line, sent only to a reader of this session's notes, never their own. */
  note: string;
  /** Whether this reader is drawn a note box for this line: a reader of the session's notes, on somebody else's line. */
  noteBox: boolean;
  /** Where an away line's person has a place this week. */
  away: { groupName: string; dateKey: string } | null;
};

export type RegisterView = {
  session: AttendanceSession;
  key: string;
  lines: RegisterLineView[];
  /** Held online for everybody. */
  heldOnline: boolean;
  finished: boolean;
  /** The reader may set lines of this session (the GET's `caller.sessions[key].writes`). */
  writes: boolean;
  /** Who reads a note on a line of this session, from the GET, or null for a reader of none. */
  noteReaders: { leads: string[]; given: string | null; leadUnread?: true } | null;
};

/**
 * THE SESSION THE REGISTER SHOWS: the one the address names when it is a
 * column, else the session the register's foot is about (the GET's
 * `ending.focus`: the latest that has started and is not finished, or else
 * the latest finished), else the last column.
 */
export function sessionShown(data: Pick<RegisterData, "sessions" | "ending">, asked: string | null): AttendanceSession | null {
  const byKey = (key: string | null | undefined) => (key ? (data.sessions.find((each) => each.sessionKey === key) ?? null) : null);
  return byKey(asked) ?? byKey(data.ending?.focus?.sessionKey) ?? data.sessions.at(-1) ?? null;
}

/** Whether a session's register is of the new kind (the GET's `shape`): taken, or to be taken, one line at a time. */
export function isLineRegister(data: Pick<RegisterData, "shape">, key: string): boolean {
  return data.shape?.[key] === 2;
}

/**
 * WHETHER THE GET COULD NOT SAY WHICH KIND THIS SESSION'S REGISTER IS: no
 * kind sent for it, and nothing stored on it (no mark, stamp, word in
 * advance, cover or switch; not finished; not "didn't happen"). This register
 * is drawn only on a course an intake names, where the GET sends the new
 * kind for every session not taken the older way, so that is a read that
 * failed: the page asks the reader to try again and never draws the older
 * grid, whose first save would take the session the older way for good.
 */
export function kindUnread(data: RegisterData, session: Pick<AttendanceSession, "sessionKey" | "held" | "pushedAt">): boolean {
  return !isLineRegister(data, session.sessionKey) && !registerStored(data, session.sessionKey) && session.held && session.pushedAt === null;
}

/**
 * A READ STARTED BEFORE A SAVE LANDED IS NEVER DRAWN: it was read before the
 * save's commit, so it would redraw that line as it was. Each read takes a
 * token as it starts; a save that lands moves the order on; a read whose
 * token is older than the last save is dropped, and the register is read
 * again.
 */
export function readOrder(): { begin: () => number; saved: () => void; current: (token: number) => boolean } {
  let saves = 0;
  return {
    begin: () => saves,
    saved: () => {
      saves += 1;
    },
    current: (token) => token === saves,
  };
}

/** A week number from a session key, for the GET's `?week=`: "w03" is 3, "w03-2" is 3; null for anything else. */
export function weekOfSessionKey(key: string | null): number | null {
  const match = key ? /^w(\d{2})(?:-\d)?$/.exec(key) : null;
  return match ? Number(match[1]) : null;
}

/** The register's lines for one session, and what the reader may do on it. */
export function registerView(data: RegisterData, session: AttendanceSession, viewerUid: string): RegisterView {
  const key = session.sessionKey;
  const week = session.weekNumber;
  const held = data.heldOnlineForAll?.[key] !== undefined;
  const records = data.records[key] ?? {};
  const online = data.online[key] ?? {};
  const saidOnline = new Set(data.onlineSaid[key] ?? []);
  const running = new Set(data.running?.[key] ?? []);
  const setBy = data.setBy[key] ?? {};
  const elsewhere = own(data.elsewhere, key) ?? {};
  const lateBy = data.lateBy?.[key] ?? {};
  const notes = data.lineNotes?.[key] ?? {};
  const readsNotes = data.noteReaders?.[key] !== undefined;

  const lines: RegisterLineView[] = [];
  for (const member of data.members) {
    const away = own(elsewhere, member.uid) ?? null;
    const awayHere = member.awayAt?.find((each) => each.weekNumber === week) ?? null;
    const due = !awayHere && !away && isRowForWeek(member, week) && week >= member.joinedWeekNumber;
    if (!due && !away && !awayHere) continue;
    const mark: AttendanceStatus | null = records[member.uid] ?? null;
    const stamp = setBy[member.uid];
    const base = {
      uid: member.uid,
      name: member.displayName,
      marked: mark !== null,
      lateBy: mark === "late" ? (lateBy[member.uid] ?? null) : null,
      seen: stamp ? stamp.at : null,
      note: notes[member.uid]?.text ?? "",
      noteBox: readsNotes && member.uid !== viewerUid,
    };
    if (!due) {
      const groupName = away?.groupName ?? awayHere?.groupName ?? "";
      const went = away?.went === true;
      lines.push({
        ...base,
        kind: went ? "went" : "away",
        answer: mark === null ? null : answerOf(mark, cameBy(mark) && online[member.uid] === true, held),
        counted: null,
        sub: [went ? wentInsteadWords(groupName) : placeElsewhereLineWords(groupName, away?.dateKey ?? "")],
        away: { groupName, dateKey: away?.dateKey ?? "" },
      });
      continue;
    }
    const runs = running.has(member.uid) && (mark === null || mark === "present");
    const reading = lineReading(
      { mark, online: cameBy(mark) && online[member.uid] === true, toldUsAt: null, saidOnline: saidOnline.has(member.uid), running: running.has(member.uid) },
      held,
    );
    const sub: string[] = [];
    const visiting = member.visitingFrom?.find((each) => each.weekNumber === week);
    if (visiting) sub.push(swappingInWords(visiting.groupName));
    if (runs) sub.push(COUNTED_AS_HERE);
    else if (reading.answer === "online" && saidOnline.has(member.uid)) sub.push(SAID_SO_BEFOREHAND);
    if (!runs && mark === "excused" && stamp?.how === "self") {
      const told = toldUsWords(stamp.at);
      if (told) sub.push(told);
    }
    if (base.lateBy !== null) sub.push(lateLineWords(base.lateBy));
    lines.push({
      ...base,
      kind: runs ? "running" : "due",
      answer: reading.answer,
      counted: reading.counted,
      sub,
      away: null,
    });
  }
  return {
    session,
    key,
    lines,
    heldOnline: held,
    finished: session.pushedAt !== null,
    writes: data.caller?.sessions[key]?.writes === true,
    noteReaders: data.noteReaders?.[key] ?? null,
  };
}

/** Whether the session has ended at `now`: its running line says "Ran it" from then. */
export function sessionEnded(session: Pick<AttendanceSession, "endsAt">, now: Date): boolean {
  return session.endsAt !== null && now.getTime() >= new Date(session.endsAt).getTime();
}

// ---------------------------------------------------------------------------
// Counting
// ---------------------------------------------------------------------------

/**
 * THE LINES STILL TO SET: a line due at this session with no answer, set or
 * counted. The line of somebody with a place at another session this week is
 * never one of them. The one count the head, the foot and Finish all say.
 */
export function linesToSet(lines: readonly RegisterLineView[]): RegisterLineView[] {
  return lines.filter((line) => (line.kind === "due" || line.kind === "running") && line.answer === null);
}

/**
 * THE LINES "EVERYONE ELSE IS HERE" SETS, as its button counts them: the
 * lines still to set but the line of one of the group's own facilitators
 * whom the register records as not there (in the GET's `facilitators` and
 * not in its `running`), which the press leaves for the person taking the
 * register. That line stays to set, and Finish waits for it.
 */
export function linesEveryoneElseSets(
  lines: readonly RegisterLineView[],
  data: Pick<RegisterData, "facilitators" | "running">,
  key: string,
): RegisterLineView[] {
  const facilitators = new Set(data.facilitators.map((each) => each.uid));
  const running = new Set(data.running?.[key] ?? []);
  return linesToSet(lines).filter((line) => !(facilitators.has(line.uid) && !running.has(line.uid)));
}

export type RegisterCounts = { due: number; here: number; online: number; notHere: number; toSet: number };

/** The head's counts: due, here (in the room, late or left early, and running it), online, not here, to set. */
export function registerCounts(lines: readonly RegisterLineView[]): RegisterCounts {
  const due = lines.filter((line) => line.kind === "due" || line.kind === "running");
  const answered = (answers: readonly LineAnswer[]) => due.filter((line) => line.answer !== null && answers.includes(line.answer)).length;
  return {
    due: due.length,
    here: answered(["here", "late", "left-early"]),
    online: answered(["online"]),
    notHere: answered(["told-us", "no-word"]),
    toSet: linesToSet(lines).length,
  };
}

/**
 * WHETHER THE SESSION'S REGISTER IS STORED: something the GET sends was read
 * off its document (a mark, a stamp, somebody's word in advance, a cover, the
 * switch). Finish refuses a register with no document, so it is offered only
 * on a stored one.
 */
export function registerStored(data: RegisterData, key: string): boolean {
  return (
    Object.keys(data.records[key] ?? {}).length > 0 ||
    Object.keys(data.setBy[key] ?? {}).length > 0 ||
    (data.onlineSaid[key] ?? []).length > 0 ||
    data.covers[key] !== undefined ||
    (data.heldOnlineForAll?.[key]?.at ?? null) !== null
  );
}

/** One register's line of the GET's `ending.pushEmails`. */
export type PushLine = NonNullable<RegisterData["ending"]>["pushEmails"][string];

/**
 * THE ADMIN'S RESEND ON A FINISHED REGISTER, or null where it is not
 * offered: the grid's own Resend (the push with `force`), offered to an admin
 * (`canEditPushed`, the grid's own test) only where the week's email did not
 * go. Two cases: the GET says the email for this finished register has not
 * gone and would go now (`sends`, with how many it emails), which is a hold
 * Finish met and has since been put right; or Finish has just answered that
 * the email it promised went to fewer people than the dialog said
 * (`failed`, this page's own memory of that answer, with the dialog's count),
 * where the email was claimed and the Resend sends it again. Never where the
 * email went as the dialog said, and never once a Resend has sent it
 * (`resent`).
 *
 * `offered` is what the press sends beside `force`, the state it was offered
 * in: no claim for a hold put right, and for the other case the claim the
 * page's own press just made, which carries no resend (a press makes its
 * claim with none). The push sends only while the claim is stored as that
 * says, so a second tab, a second admin or a retry after a lost answer
 * never emails the group a second time.
 */
export function resendOffer(
  data: Pick<RegisterData, "canEditPushed" | "ending">,
  view: Pick<RegisterView, "key" | "finished">,
  memory: { failed: { key: string; emails: number } | null; resent: string | null },
): { emails: number; again: boolean; line: PushLine | null; offered: ResendOffered } | null {
  if (!view.finished || data.canEditPushed !== true || memory.resent === view.key) return null;
  if (memory.failed?.key === view.key && memory.failed.emails > 0) return { emails: memory.failed.emails, again: true, line: null, offered: { claimed: true, forceCount: 0 } };
  const line = data.ending?.pushEmails?.[view.key];
  return line?.kind === "sends" && line.emails > 0 ? { emails: line.emails, again: false, line, offered: { claimed: false } } : null;
}

/**
 * WHETHER THE WAY ON TO THE SESSION REPORT IS DRAWN under the register
 * ("Next: two minutes on how it went."). Asked as the older grid asks it:
 * of a reader the GET says writes this session's report (its
 * `caller.sessions[key].reports`, the one answer `registerSessionAccess`
 * gives both registers: the group's facilitators, and whoever took this
 * session's register in a facilitator's place), on a session that was held.
 * The grid offers it from the session's start; this register offers it once
 * the register is finished, whenever the reader comes back to it, and
 * straight after a Finish pressed on this page that stayed to say the push's
 * answer (`justFinished`, before the register is read again). Never to an
 * admin or a lead who did not take the session: they write no report.
 */
export function reportOffered(
  data: Pick<RegisterData, "caller">,
  session: Pick<AttendanceSession, "held">,
  view: Pick<RegisterView, "key" | "finished">,
  justFinished: boolean,
): boolean {
  return data.caller?.sessions[view.key]?.reports === true && session.held && (view.finished || justFinished);
}

/** Whether Finish can be pressed: every line due is set, on a stored register not finished. */
export function finishReady(view: RegisterView, data: RegisterData): boolean {
  const counts = registerCounts(view.lines);
  return !view.finished && counts.due > 0 && counts.toSet === 0 && registerStored(data, view.key);
}

/** When the register was last saved, as the GET says it: the newest line set from the register. "" for none. */
export function lastSavedAt(data: RegisterData, key: string): string {
  let newest = "";
  for (const stamp of Object.values(data.setBy[key] ?? {})) {
    if (stamp.how === "self" || stamp.how === "approval" || !stamp.at) continue;
    if (stamp.at > newest) newest = stamp.at;
  }
  return newest;
}

// ---------------------------------------------------------------------------
// Finish's dialog
// ---------------------------------------------------------------------------

export type FinishSummary = {
  here: number;
  late: { name: string; lateBy: LateBy | null }[];
  online: string[];
  notHere: { name: string; toldUs: string | null }[];
};

/** What Finish's dialog lists: how many are here and who was late, how late; who was online; who is not here, and who told us when. */
export function finishSummary(view: RegisterView, data: RegisterData): FinishSummary {
  const setBy = data.setBy[view.key] ?? {};
  const out: FinishSummary = { here: 0, late: [], online: [], notHere: [] };
  for (const line of view.lines) {
    if (line.kind !== "due" && line.kind !== "running") continue;
    if (line.answer === "here" || line.answer === "late" || line.answer === "left-early") out.here += 1;
    if (line.answer === "late") out.late.push({ name: line.name, lateBy: line.lateBy });
    if (line.answer === "online") out.online.push(line.name);
    if (line.answer === "told-us" || line.answer === "no-word") {
      const stamp = setBy[line.uid];
      out.notHere.push({ name: line.name, toldUs: line.answer === "told-us" && stamp?.how === "self" ? stamp.at : null });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// The sheet's answers
// ---------------------------------------------------------------------------

/** One answer as the sheet offers it: an answer, and how late beside Late. */
export type SheetValue = "here" | "late-15" | "late-30" | "late-60" | "left-early" | "online" | "told-us" | "no-word";

/** What a sheet value saves: the answer and how late. */
export function answerOfSheet(value: SheetValue): { answer: LineAnswer; lateBy: LateBy | null } {
  switch (value) {
    case "late-15":
      return { answer: "late", lateBy: 15 };
    case "late-30":
      return { answer: "late", lateBy: 30 };
    case "late-60":
      return { answer: "late", lateBy: 60 };
    default:
      return { answer: value, lateBy: null };
  }
}

/** The sheet value a line reads as, ticked when the sheet opens; null for a line not set. */
export function sheetValueOf(line: Pick<RegisterLineView, "answer" | "lateBy">): SheetValue | null {
  if (line.answer === null) return null;
  if (line.answer === "late") return line.lateBy === 30 ? "late-30" : line.lateBy === 60 ? "late-60" : "late-15";
  return line.answer;
}

/**
 * WHAT A SAVE SENDS AS THE NOTE: nothing at all unless the reader is drawn
 * the note box for this line (a reader of the session's notes, on somebody
 * else's line) and changed what it held; then the words as typed, "" taking
 * the note away. A note the route would refuse is never sent.
 */
export function noteToSend(line: Pick<RegisterLineView, "noteBox" | "note">, written: string): string | undefined {
  if (!line.noteBox) return undefined;
  const text = written.trim();
  return text === line.note.trim() ? undefined : text;
}

// ---------------------------------------------------------------------------
// After a save
// ---------------------------------------------------------------------------

/**
 * THE GET'S ANSWER WITH ONE LINE'S SAVE APPLIED, as the route answered it:
 * its mark, where they were and how late as the line module stores the
 * answer, its stamp (`seen`), and its note when one was saved with it. A line
 * cleared loses all four. Pure, so the page draws the route's answer without
 * reading the register again.
 */
export function withLineSaved(
  data: RegisterData,
  key: string,
  saved: LineNow,
  note: { text: string; at: string | null } | null,
  how: "facilitator" | "cover",
): RegisterData {
  const held = data.heldOnlineForAll?.[key] !== undefined;
  const uid = saved.uid;
  const records = { ...(data.records[key] ?? {}) };
  const online = { ...(data.online[key] ?? {}) };
  const lateBy = { ...(data.lateBy?.[key] ?? {}) };
  const setBy = { ...(data.setBy[key] ?? {}) };
  if (saved.answer === null) {
    delete records[uid];
    delete online[uid];
    delete lateBy[uid];
    delete setBy[uid];
  } else {
    const stored = storedOf(saved.answer, saved.lateBy, held);
    records[uid] = stored.mark;
    if (stored.online === null) delete online[uid];
    else online[uid] = stored.online;
    if (stored.lateBy === null) delete lateBy[uid];
    else lateBy[uid] = stored.lateBy;
    if (saved.seen !== null) setBy[uid] = { name: setBy[uid]?.name ?? "", at: saved.seen, how, yours: true };
  }
  const next: RegisterData = {
    ...data,
    records: { ...data.records, [key]: records },
    online: { ...data.online, [key]: online },
    setBy: { ...data.setBy, [key]: setBy },
    lateBy: { ...(data.lateBy ?? {}), [key]: lateBy },
  };
  if (note && data.lineNotes) {
    const notes = { ...(data.lineNotes[key] ?? {}) };
    if (note.text && note.at) notes[uid] = { text: note.text, at: note.at };
    else delete notes[uid];
    next.lineNotes = { ...data.lineNotes, [key]: notes };
  }
  return next;
}

// ---------------------------------------------------------------------------
// Taking the register in a facilitator's place
// ---------------------------------------------------------------------------

/**
 * THE HEAD A READER WHO IS NOT ONE OF THE GROUP'S FACILITATORS SEES on a
 * register not finished, from the GET's cover and stamps alone:
 *  - their own cover in the facilitators' place, or a register none of the
 *    facilitators has started (their first line takes it): "You’re taking
 *    this register in {names}’s place.";
 *  - with lines one of the group's facilitators set: "The {n} lines {names}
 *    set are kept. The register will say who finished it.";
 *  - anybody else's cover, a given session, or one that no longer stands:
 *    the register's own line about it (`placeLine`).
 * Null for one of the group's facilitators, and once finished.
 */
export function takingHead(data: RegisterData, session: AttendanceSession, finished: boolean): string[] | null {
  const caller = data.caller;
  if (!caller || caller.facilitates || finished) return null;
  const key = session.sessionKey;
  const cover = data.covers[key] ?? null;
  const facilitatorLines = Object.values(data.setBy[key] ?? {}).filter((stamp) => stamp.how === "facilitator");
  const setters = [...new Set(facilitatorLines.map((stamp) => firstWordOf(stamp.name)).filter(Boolean))];
  const kept = facilitatorLines.length > 0 && setters.length > 0 ? keptLinesWords(facilitatorLines.length, setters) : null;
  const out: string[] = [];
  const staff = caller.standing === "admin" || caller.standing === "lead";
  if (cover && cover.yours && cover.live && cover.kind === "self" && cover.covering.length > 0) {
    out.push(takingInPlaceWords(cover.covering.map((each) => each.name)));
    if (kept) out.push(kept);
  } else if (!cover && staff && !session.facilitatorStarted && data.facilitators.length > 0) {
    out.push(takingInPlaceWords(data.facilitators.map((each) => each.name)));
  } else if (!cover && staff && session.facilitatorStarted) {
    if (kept) out.push(kept);
  } else {
    const line = placeLine({ cover, facilitators: data.facilitators, readerFacilitates: false, facilitatorStarted: session.facilitatorStarted, finished });
    if (line) out.push(line);
  }
  return out.length > 0 ? out : null;
}

// ---------------------------------------------------------------------------
// After Finish: the line's correction, or the ask for one
// ---------------------------------------------------------------------------

const CORRECTION_VALUES: readonly SheetValue[] = ["here", "late-15", "late-30", "late-60", "left-early", "online", "told-us", "no-word"];

/**
 * THE LINES A FINISHED LINE CAN BE PUT TO, in this register's six answers
 * with how late, as the correction and the ask send them (`lineBody`): every
 * one that stores something other than the line does now, each once (while
 * the register is held online for everybody, Joined online stores what Here
 * does). With what the line says now, in the same words.
 */
export function correctionChoices(line: Pick<RegisterLineView, "answer" | "lateBy">, held: boolean): { choices: LineChoice[]; says: string } {
  const sameAs = (a: StoredLine, b: StoredLine) => a.mark === b.mark && (a.online === true) === (b.online === true) && a.lateBy === b.lateBy;
  const now = line.answer === null ? null : storedOf(line.answer, line.answer === "late" ? line.lateBy : null, held);
  const choices: LineChoice[] = [];
  const kept: StoredLine[] = [];
  for (const value of CORRECTION_VALUES) {
    const { answer, lateBy } = answerOfSheet(value);
    const stored = storedOf(answer, lateBy, held);
    if ((now && sameAs(stored, now)) || kept.some((each) => sameAs(each, stored))) continue;
    kept.push(stored);
    choices.push({
      key: `answer-${value}`,
      status: stored.mark,
      online: stored.online === true,
      words: answerWords(answer, lateBy),
      ...(stored.lateBy !== null ? { lateBy: stored.lateBy } : {}),
    });
  }
  return { choices, says: line.answer === null ? "Not set" : answerWords(line.answer, line.lateBy) };
}
