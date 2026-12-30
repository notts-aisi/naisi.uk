import type { Firestore } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { isAddressableId } from "@/lib/addressableId";
import {
  courseTakesTwoParts,
  gateCoveringReportWriter,
  gateReportWriter,
  loadReportSession,
  sessionsOf,
  writesNotesAboutPeople,
  type ReportSession,
  type ReportWriter,
} from "@/lib/courses/sessionReports/context";
import {
  kindRefusal,
  mentionRefusal,
  mentionsStillStanding,
  parseAnyReportBody,
  pickRefusal,
  reportKindOf,
  unclearRefusal,
  type ParsedPeople,
  type ParsedQuestions,
} from "@/lib/courses/sessionReports/model";
import {
  REPORT_REFUSAL,
  closedRefusal,
  noReportLine,
  notOpenRefusal,
  undatedLine,
} from "@/lib/courses/sessionReports/words";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import {
  COURSE_SESSION_REPORTS_COLLECTION,
  TWO_PART_REPORT,
  aboutUidsOf,
  forCommitteeOf,
  normalizeSessionReport,
  sessionReportId,
  staffUidsOf,
  twoPartAboutUids,
} from "@/lib/firestore/courseSessionReports";

/**
 * A FACILITATOR'S SESSION REPORT: one facilitator's own report on one session
 * of their group, sent straight after the register and changed until the
 * group's next session starts.
 *
 *   PUT { sessionKey, answers }  ->  { ok: true, sentAt, updatedAt }
 *
 * WHO WRITES: a live facilitator of THIS group, each their own report
 * (`gateReportWriter`), and whoever took this session's register in a
 * facilitator's place while that holds (`gateCoveringReportWriter`), whose
 * report records whose place they took (`coveringFor`). The programme's lead
 * and admins read the reports on the programme's page and write none unless
 * they took the register; a co-facilitator never reads another
 * facilitator's. Everybody else, and a group that is not there, is one 403.
 *
 * ORDER: view-as refused, the session, the body (a 400 with a sentence a
 * person can act on, before anything is read), the database, the group and
 * the gate, the run, the session's report window, the register (a session it
 * says did not happen has no report), who may be picked and the week's
 * parts, the write.
 *
 * WHAT IS KEPT: the answers by their fixed question ids, everybody picked by
 * account (`aboutUids`), the week's parts as they read now, when it was first
 * sent and when last. One document per writer per session, so a second press
 * replaces the first and keeps when it was first sent.
 *
 * NOTHING READS REPORTS HERE. There is no GET: the facilitator's page reads
 * the writer's own on the server, and the programme's page reads them all
 * after its own gate. `firestore.rules` refuses every browser. Nobody is
 * emailed or told: a report waits for the lead and admins on the programme's
 * page.
 *
 * ── A REPORT IN TWO PARTS, on a course an intake names ────────────────────
 * The same writers, the same session, window and register, then two presses
 * instead of one (`parseAnyReportBody` tells them apart by the body):
 *
 *   PUT { sessionKey, part: "people", mentions }     ->  { ok: true, mentionsSavedAt }
 *   PUT { sessionKey, part: "questions", answers }   ->  { ok: true, sentAt, updatedAt }
 *
 * Part one ("Anybody to mention?") is a facilitator's notes about the people
 * the register has down as having come, visitors included, never the writer
 * (`mentionRefusal`, a 400 that writes nothing), and is stored only for a
 * writer `writesNotesAboutPeople` answers yes for. It leaves the report not
 * sent (`sentAt: null`) until part two is sent. Each press keeps the other
 * part's answers, except that part two sends only the notes that still
 * stand: about people the register still has down as having come, and none
 * from a writer `writesNotesAboutPeople` answers no for
 * (`mentionsStillStanding`). Every press keeps staff's lines about the report
 * (`spokenTo`, `committeeSettled`, `followUp`) as they are.
 *
 * WHICH KIND A PRESS MAY BE. A report already stored decides its own kind,
 * so neither kind is ever written over the other: a report of the eight
 * questions sent on a course before it took two parts is changed as the
 * eight questions, and a report in two parts never takes them. With none
 * stored, the course decides, asked once the gate has let the writer in
 * (`courseTakesTwoParts`): two parts on a course an intake names, the eight
 * questions on any other. A press of the other kind is a 400 that writes
 * nothing. When the kind cannot be known (the terms unread, and no combined
 * form naming the run, where the eight questions go on as they always have),
 * every press is a 503 that writes nothing.
 */

export type SessionReportSent = { ok: true; sentAt: string; updatedAt: string };

/** Part one of a report in two parts, saved. */
export type SessionReportPeopleSaved = { ok: true; mentionsSavedAt: string };

export async function PUT(req: Request, ctx: { params: Promise<{ groupId: string }> }) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const { groupId } = await ctx.params;
  if (!isAddressableId(groupId)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  // The body is checked before any document is read.
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: REPORT_REFUSAL.body }, { status: 400 });
  }
  const parsed = parseAnyReportBody(raw);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  // ── The gate ──────────────────────────────────────────────────────────────
  // A facilitator of the group; or else whoever took THIS session's register
  // in a facilitator's place while it holds, who keeps the first refusal
  // when they did not.
  const now = new Date();
  const first = await gateReportWriter(db, actor, groupId);
  const gated = first.ok ? first : ((await gateCoveringReportWriter(db, actor, groupId, parsed.sessionKey, now)) ?? first);
  if (!gated.ok) return NextResponse.json({ error: gated.error }, { status: gated.status });
  const { group, run } = gated;

  // ── The session, its window and its register ──────────────────────────────
  const sessions = sessionsOf(run, group);
  const asked = sessions.find((session) => session.sessionKey === parsed.sessionKey);
  if (!asked) return NextResponse.json({ error: REPORT_REFUSAL.session }, { status: 400 });
  const session = await loadReportSession(db, gated, parsed.sessionKey, now, sessions);
  if (!session) {
    // Called off through "Change a session", or with no day and time to open at.
    const why = asked.cancelled ? noReportLine(asked.weekNumber, asked.occurrence) : undatedLine(asked.weekNumber, asked.occurrence);
    return NextResponse.json({ error: why }, { status: 409 });
  }
  const { weekNumber, occurrence } = session.window.session;
  if (session.state === "not-yet") {
    return NextResponse.json({ error: notOpenRefusal(weekNumber, occurrence) }, { status: 409 });
  }
  if (session.state === "closed") {
    return NextResponse.json({ error: closedRefusal(weekNumber, occurrence, session.window.nextWeekNumber) }, { status: 409 });
  }
  if (!session.held) return NextResponse.json({ error: noReportLine(weekNumber, occurrence) }, { status: 409 });

  // ── Which kind of report the course takes ─────────────────────────────────
  // Asked once, before the write; a report already stored decides its own
  // kind inside the write (`reportKindOf`). When it cannot be known, nothing
  // is stored, except on a run a combined form names, where the eight
  // questions go on as they always have (`courseTakesTwoParts`).
  const courseTwoParts = await courseTakesTwoParts(db, run.id);
  if (parsed.form !== "eight") return sendTwoParts(db, parsed, { actorUid: actor.uid, gated, session, now, courseTwoParts });

  // ── The write ─────────────────────────────────────────────────────────────
  // One document per writer per session: a second press replaces the answers
  // and keeps when the report was first sent. A report in two parts stored
  // there is never written over by the eight questions.
  const ref = db
    .collection(COURSE_SESSION_REPORTS_COLLECTION)
    .doc(sessionReportId(run.id, group.id, parsed.sessionKey, actor.uid));
  const written = await db.runTransaction(async (tx): Promise<{ refused: Refusal } | { sentAt: Date }> => {
    const snap = await tx.get(ref);
    const before = snap.exists ? normalizeSessionReport(snap.id, snap.data() ?? {}) : null;
    const wrongKind = kindRefusal(reportKindOf(before, courseTwoParts), "eight");
    if (wrongKind) return { refused: wrongKind };

    // ── Who it picks, and the parts it ticks ────────────────────────────────
    const picked = pickRefusal(
      parsed.answers,
      new Set(session.came.map((person) => person.uid)),
      new Set(session.inGroup.map((person) => person.uid)),
    );
    if (picked) return { refused: { status: 400, error: picked } };
    const ticked = unclearRefusal(parsed.answers, new Set(session.parts.map((part) => part.id)));
    if (ticked) return { refused: { status: 400, error: ticked } };

    const firstSent = before?.sentAt ?? now;
    tx.set(ref, {
      runId: run.id,
      groupId: group.id,
      sessionKey: parsed.sessionKey,
      weekNumber,
      occurrence,
      writerUid: actor.uid,
      answers: parsed.answers,
      aboutUids: aboutUidsOf(parsed.answers),
      parts: session.parts,
      // Whose place the writer took, when they took the register for them.
      ...(gated.coveringFor.length > 0 ? { coveringFor: gated.coveringFor } : {}),
      sentAt: firstSent,
      updatedAt: now,
    });
    return { sentAt: firstSent };
  });
  if ("refused" in written) return NextResponse.json({ error: written.refused.error }, { status: written.refused.status });

  const answer: SessionReportSent = { ok: true, sentAt: written.sentAt.toISOString(), updatedAt: now.toISOString() };
  return NextResponse.json(answer);
}

/** A press refused inside the write, which then writes nothing. */
type Refusal = { status: 400 | 503; error: string };

/**
 * Staff's lines on a report, as stored: every save of the writer's keeps them
 * whole, with the staff they name (`staffUids`) worked out again from them.
 */
function staffLinesOf(stored: Record<string, unknown>): Record<string, unknown> {
  const kept: Record<string, unknown> = {};
  for (const key of ["spokenTo", "committeeSettled", "followUp"] as const) {
    if (stored[key] !== undefined) kept[key] = stored[key];
  }
  if (Object.keys(kept).length > 0 || stored.staffUids !== undefined) kept.staffUids = staffUidsOf(kept);
  return kept;
}

/**
 * ONE PRESS ON A REPORT IN TWO PARTS, for a writer the gate let in, on a
 * session that is open and was held: part one's notes about the people who
 * came, or part two's three questions. One document per writer per session,
 * as for the eight questions.
 */
async function sendTwoParts(
  db: Firestore,
  parsed: ParsedPeople | ParsedQuestions,
  input: { actorUid: string; gated: ReportWriter; session: ReportSession; now: Date; courseTwoParts: boolean | null },
) {
  const { actorUid, gated, session, now, courseTwoParts } = input;
  const { group, run } = gated;
  const { weekNumber, occurrence } = session.window.session;

  // The one question before any note about a person is kept.
  const mayNote = writesNotesAboutPeople(gated);
  if (parsed.form === "people" && !mayNote) return NextResponse.json({ error: REPORT_REFUSAL.noNotes }, { status: 403 });

  const ref = db.collection(COURSE_SESSION_REPORTS_COLLECTION).doc(sessionReportId(run.id, group.id, parsed.sessionKey, actorUid));
  const written = await db.runTransaction(async (tx): Promise<{ refused: Refusal } | { sentAt: Date | null; mentionsSavedAt: Date | null }> => {
    const snap = await tx.get(ref);
    const stored = snap.exists ? ((snap.data() ?? {}) as Record<string, unknown>) : {};
    const before = snap.exists ? normalizeSessionReport(snap.id, stored) : null;
    // A report of the eight questions stored here is never written over.
    const wrongKind = kindRefusal(reportKindOf(before, courseTwoParts), "two-part");
    if (wrongKind) return { refused: wrongKind };
    if (parsed.form === "people") {
      const refused = mentionRefusal(parsed.mentions, new Set(session.came.map((person) => person.uid)), actorUid);
      if (refused) return { refused: { status: 400, error: refused } };
    }
    const was = before?.twoPart ?? null;
    const kept = staffLinesOf(stored);
    // Part two sends only the notes that still stand: about people the
    // register still has down as having come, from a writer who may note them.
    const mentions =
      parsed.form === "people"
        ? parsed.mentions
        : mentionsStillStanding(was?.mentions ?? [], new Set(session.came.map((person) => person.uid)), actorUid, mayNote);
    const questions =
      parsed.form === "questions"
        ? parsed.answers
        : { howWord: was?.howWord ?? null, forLead: was ? (before?.answers.forLead ?? "") : "", wantsHand: was?.wantsHand ?? null, handNote: was?.handNote ?? "" };
    const mentionsSavedAt = parsed.form === "people" ? now : (was?.mentionsSavedAt ?? null);
    // Sent once part two is: until then the report is the writer's alone.
    const sentBefore = before && !before.unsent ? before.sentAt : null;
    const sentAt = parsed.form === "questions" ? (sentBefore ?? now) : sentBefore;
    tx.set(ref, {
      runId: run.id,
      groupId: group.id,
      sessionKey: parsed.sessionKey,
      weekNumber,
      occurrence,
      writerUid: actorUid,
      kind: TWO_PART_REPORT,
      answers: { how: null, forLead: questions.forLead, howWord: questions.howWord, wantsHand: questions.wantsHand, handNote: questions.handNote, mentions },
      aboutUids: twoPartAboutUids(mentions, kept as { spokenTo?: Record<string, unknown>; committeeSettled?: Record<string, unknown> }),
      ...(gated.coveringFor.length > 0 ? { coveringFor: gated.coveringFor } : {}),
      mentionsSavedAt,
      forCommittee: forCommitteeOf(mentions),
      sentAt,
      updatedAt: now,
      ...kept,
    });
    return { sentAt, mentionsSavedAt };
  });
  if ("refused" in written) return NextResponse.json({ error: written.refused.error }, { status: written.refused.status });

  if (parsed.form === "people") {
    const saved: SessionReportPeopleSaved = { ok: true, mentionsSavedAt: (written.mentionsSavedAt ?? now).toISOString() };
    return NextResponse.json(saved);
  }
  const answer: SessionReportSent = { ok: true, sentAt: (written.sentAt ?? now).toISOString(), updatedAt: now.toISOString() };
  return NextResponse.json(answer);
}

