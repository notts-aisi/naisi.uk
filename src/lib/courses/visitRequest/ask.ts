import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { KIND_UNKNOWN, readCourse, type CourseRead } from "@/lib/courses/fourChoices/intake";
import { londonDateKey } from "@/lib/courses/weekPlan";
import { excusedRequestUrl } from "@/lib/email/excusedEmail";
import type { SessionUser } from "@/lib/firebase/session";
import { VISIT_KIND } from "@/lib/firestore/courseMemberRequests";
import { COURSE_REQUESTS_COLLECTION } from "@/lib/firestore/courseRequests";
import { ADMIN_EMAILS_A_DAY, adminsToldTodayIn, askerNameForAdmins, emailAdminsWords } from "../excused/alert";
import { memberSessionChoices, planVisit, readVisitFacts, txReader } from "../visit/plan";
import { aRequestWaits } from "../requests/oneAtATime";
import { moveStandingsOf } from "../moveRequest/standing";
import { offeredWeekOf, standingsOf } from "./own";
import type { VisitAskPress } from "./model";
import { ASK_REFUSAL, newVisitRequestEmailWords } from "./words";
import { COURSE_NOT_CHECKED } from "../fourChoices/words";

/**
 * ASKING TO GO TO ANOTHER GROUP'S SESSION FOR ONE WEEK: the ask route's work.
 *
 * WHO: the caller about their own place, by their own uid, and only somebody
 * the staff visit could arrange a visit for (`readVisitFacts` as the member).
 * WHICH WEEK: the week of their next session (`offeredWeekOf`), never sent
 * by the page. WHICH SESSION: one the form offers that week
 * (`memberSessionChoices`), with a place, and one the staff visit's own plan
 * would arrange now (`planVisit`), so a request never asks for what its
 * approval would refuse at the moment it is sent.
 *
 * EVERY REFUSAL IS ONE SENTENCE AND WRITES NOTHING: nothing can be asked
 * (no place, no week, a visit standing, their session started, a request to
 * be excused waiting about it); one waiting already ("One request at a
 * time", over their requests of this kind and of a change of group on this
 * run, `../requests/oneAtATime.ts`); no session
 * chosen; one the form no longer offers; one that has just filled.
 *
 * WHAT IT WRITES: one `courseRequests` document of kind `visit`, in a
 * transaction that reads the facts first (the run, its groups, every active
 * place for the count, the person's requests), so two asks at once cannot
 * both land. Nothing on any register or place. The admins are emailed after
 * the commit, through the alert requests to be excused send, under the same
 * daily cap (`adminsToldOn`, which counts every kind of theirs on the run)
 * and the same switch.
 *
 * THE COURSE'S KIND, read once before the transaction (`readCourse`, handed
 * in by the route; read here when no caller has) and handed to the facts, so
 * no term is read inside it: the programme whose ids the request keeps, and
 * whether it is an intake's course, as a combined form's course has always
 * been answered, with the per-course terms unread too. When the kind cannot
 * be known the press is refused with one sentence (`COURSE_NOT_CHECKED`)
 * before the transaction: nothing is written and nobody is emailed.
 */

export type VisitAskOutcome =
  | { ok: true; request: { id: string; askedAt: string; weekNumber: number; hostGroupId: string } }
  | { ok: false; status: 404 | 409 | 500; error: string };

const refuse = (status: 404 | 409 | 500, error: string): VisitAskOutcome => ({ ok: false, status, error });

export async function askForVisit(
  db: Firestore,
  user: SessionUser,
  runId: string,
  press: VisitAskPress,
  now: Date,
  /** The course's kind as the route read it for this run (`readCourse`); absent, read here. */
  course?: CourseRead,
): Promise<VisitAskOutcome> {
  const read = course ?? (await readCourse(db, runId));
  // The kind not known: refused before the transaction, and nothing is written, counted or emailed.
  if (read.kind === KIND_UNKNOWN) return refuse(500, COURSE_NOT_CHECKED);
  const naming = read.naming;
  const requestRef = db.collection(COURSE_REQUESTS_COLLECTION).doc();
  const todayKey = londonDateKey(now);
  let told: { hostName: string; homeName: string; weekNumber: number; host: { dateKey: string; startTimeLocal: string } } | null = null;
  const outcome = await db.runTransaction(async (tx): Promise<VisitAskOutcome> => {
    told = null;
    const found = await readVisitFacts(txReader(tx), db, runId, user.uid, "ahead", now, "member", read);
    // Nobody the staff visit could arrange one for: one sentence, whatever the reason.
    if (!found.ok) return refuse(404, ASK_REFUSAL.nothingToAsk);
    const { facts } = found;
    const standings = standingsOf(facts, now);
    // One request at a time, across kinds: a request to change group waiting counts too.
    if (aRequestWaits(standings.values(), moveStandingsOf(facts).values())) return refuse(409, ASK_REFUSAL.alreadyWaiting);
    const week = offeredWeekOf(facts, standings, now);
    if (!week) return refuse(409, ASK_REFUSAL.nothingToAsk);
    const choices = memberSessionChoices(facts, week.weekNumber, now);
    const chosen = choices.find((choice) => choice.groupId === press.hostGroupId) ?? null;
    // No session with a place (none offered at all included): the sentence the form says itself.
    if (!chosen) return refuse(409, choices.every((choice) => choice.full) ? ASK_REFUSAL.noneWithAPlace : ASK_REFUSAL.notOffered);
    if (chosen.full) return refuse(409, choices.every((choice) => choice.full) ? ASK_REFUSAL.noneWithAPlace : ASK_REFUSAL.justFilled);
    // What its approval would ask, now: everything the staff visit refuses is refused here.
    const planned = planVisit(facts, week.weekNumber, press.hostGroupId, user.uid, now);
    if (!planned.ok) return refuse(409, ASK_REFUSAL.notOffered);
    if (planned.plan.overLimit !== null) return refuse(409, ASK_REFUSAL.justFilled);
    const adminsToldToday = await adminsToldTodayIn(tx, db, user.uid, runId, todayKey);
    const tellsAdmins = adminsToldToday < ADMIN_EMAILS_A_DAY;
    const host = planned.plan.hostSession;
    tx.create(requestRef, {
      kind: VISIT_KIND,
      runId: facts.run.id,
      groupId: week.home.id,
      roundId: naming?.roundId ?? null,
      programmeId: naming?.programmeId ?? null,
      sessionKey: week.session.sessionKey,
      weekId: week.session.weekId,
      subjectUid: user.uid,
      askedByUid: user.uid,
      askedAt: now,
      change: {
        weekNumber: week.weekNumber,
        hostGroupId: planned.plan.hostGroupId,
        hostSessionKey: host.sessionKey,
        asked: { dateKey: host.dateKey, startTimeLocal: host.session.startTimeLocal },
        online: press.online,
        replies: [],
      },
      reason: press.reason,
      ...(tellsAdmins ? { adminsToldOn: todayKey } : {}),
      status: "waiting",
      handlingUid: null,
      handlingAt: null,
      decidedByUid: null,
      decidedAt: null,
      withdrawnAt: null,
      dismissedAt: null,
      reply: "",
      history: [{ what: "asked", byUid: user.uid, at: now }],
      updatedAt: now,
    });
    told = tellsAdmins
      ? {
          hostName: planned.plan.hostName,
          homeName: planned.plan.homeName,
          weekNumber: week.weekNumber,
          host: { dateKey: host.dateKey, startTimeLocal: host.session.startTimeLocal },
        }
      : null;
    return { ok: true, request: { id: requestRef.id, askedAt: now.toISOString(), weekNumber: week.weekNumber, hostGroupId: planned.plan.hostGroupId } };
  });
  // The admins who decide these are told, once the request is written and
  // outside its transaction: a failed send never fails the ask.
  const written = told as { hostName: string; homeName: string; weekNumber: number; host: { dateKey: string; startTimeLocal: string } } | null;
  if (outcome.ok && written) {
    try {
      const personName = await askerNameForAdmins(db, user.uid);
      await emailAdminsWords(db, {
        runId,
        askerUid: user.uid,
        words: newVisitRequestEmailWords({ personName, hostName: written.hostName, homeName: written.homeName, weekNumber: written.weekNumber, host: written.host, askedAt: now }),
        link: excusedRequestUrl(process.env.NEXT_PUBLIC_APP_URL ?? "", outcome.request.id),
        which: "excused",
      });
    } catch (err) {
      console.error("[visit request email] could not tell the admins", runId, err instanceof Error ? err.message : "unknown");
    }
  }
  return outcome;
}
