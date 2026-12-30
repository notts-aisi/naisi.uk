import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { loadToldRegisterMembers } from "@/lib/courses/registerAccess";
import { sessionInstants } from "@/lib/courses/sessions";
import type { CourseGroupDoc } from "@/lib/firestore/courseGroups";
import { SURVEYS_COLLECTION, isCheckIn, normalizeSurvey, type CheckInSurveyDoc } from "@/lib/firestore/surveys";
import { pageCodeShape } from "@/lib/qr/pageCode";
import { answersOf, isOpen, peopleOf, sentCountOf } from "../repo";
import { checkInSurveyId } from "./ids";
import { facilitatorCount, windowState, type FacilitatorCount } from "./model";
import { checkInProgrammeOf } from "./programme";
import { readCheckInSession, readRegisterMarks } from "./sessionRead";
import {
  closeConfirmWords,
  closesByItselfWords,
  sentSoFarWords,
  tooFewWords,
  totalsHeadingWords,
  totalsLineParts,
} from "./words";

/**
 * WHAT THE REGISTER'S CHECK-IN CARD IS HANDED, for a group's facilitators and
 * admins (the route has asked `gateGroupRegister` first): the one floored
 * view of a check-in a facilitator ever reads.
 *
 *  - Before it is opened, within its window (from the session's start until
 *    11pm the next day), on a run a programme or an intake names
 *    (`checkInProgrammeOf`, the opener's own question, the same for both;
 *    nothing is offered when that question cannot be read): that it can be
 *    opened, when it would close, and
 *    which of the register's rows it can reach (the rows
 *    Publish has told, never the group's facilitators), so the button counts
 *    who it is for from the marks on the screen. An admin's register also
 *    shows people Publish has not told yet; the check-in never counts them.
 *  - While it is open: how many have sent it, of how many it is for, never
 *    who; when it closes; and the code to show the room.
 *  - Once it has closed: its totals from three answers, how many answered
 *    among them (`facilitatorCount`), never a comment, never who.
 *
 * Beside it, the group's latest closed check-in before this session's, with
 * its totals the same way. Every answer is counted here and none leaves: what
 * is handed back is counts, averages and the options' own words, as lines.
 */

export type CheckInCodeView = { size: number; d: string; address: string };

export type CheckInCardView =
  /** Within its window, not opened yet. `counted` are the rows it can reach when marked there. */
  | { state: "ready"; closes: string; counted: string[] }
  | { state: "open"; sent: string; answered: number; of: number; closes: string; confirm: string; code: CheckInCodeView }
  /** Once it has closed: "Week 3’s check-in, Group C", and its totals (with how many answered) or too few. */
  | { state: "closed"; heading: string; totals: string[] | null; tooFew: string | null };

export type CheckInTotalsView = { heading: string; totals: string[] | null; tooFew: string | null };

export type CheckInRegisterView = {
  sessionKey: string;
  /** The check-in for this session, or null when it has none now. */
  card: CheckInCardView | null;
  /** The group's latest closed check-in before this session's, when the card is not a closed one itself. */
  last: CheckInTotalsView | null;
};

/** A closed check-in's totals as lines, or too few to show. */
function totalsLines(count: FacilitatorCount): { totals: string[] | null; tooFew: string | null } {
  if (count.state !== "closed") return { totals: null, tooFew: null };
  return count.totals ? { totals: totalsLineParts(count.totals), tooFew: null } : { totals: null, tooFew: tooFewWords(count.answered, count.of) };
}

/** A closed check-in, counted for its group's facilitators: its answers read here, and only numbers kept. */
async function closedCount(db: Firestore, survey: CheckInSurveyDoc): Promise<FacilitatorCount> {
  const answers = await answersOf(db, survey);
  return facilitatorCount("closed", survey.items, answers, sentCountOf(survey));
}

/**
 * The group's latest closed check-in of a session before `beforeKey`'s, by
 * the ids its sessions give (no query), or null.
 */
async function lastClosed(
  db: Firestore,
  runId: string,
  group: CourseGroupDoc,
  sessions: readonly { sessionKey: string; startsAt: Date | null }[],
  beforeKey: string,
  now: Date,
): Promise<CheckInSurveyDoc | null> {
  const earlier = sessions.filter((each) => each.sessionKey !== beforeKey && each.startsAt && each.startsAt.getTime() <= now.getTime());
  if (earlier.length === 0) return null;
  const snaps = await db.getAll(...earlier.map((each) => db.collection(SURVEYS_COLLECTION).doc(checkInSurveyId(runId, group.id, each.sessionKey))));
  let best: CheckInSurveyDoc | null = null;
  for (const snap of snaps) {
    if (!snap.exists) continue;
    const survey = normalizeSurvey(snap.id, snap.data() ?? {});
    if (!isCheckIn(survey) || survey.audience.groupId !== group.id || isOpen(survey, now)) continue;
    const at = survey.checkIn.startsAt?.getTime() ?? 0;
    if (!best || at > (best.checkIn.startsAt?.getTime() ?? 0)) best = survey;
  }
  return best;
}

/**
 * Whether a check-in was ever opened for one session of a group: for the
 * preview of calling that session off after it passed. Nothing of it is read
 * but that it exists.
 */
export async function checkInWasOpened(db: Firestore, runId: string, groupId: string, sessionKey: string): Promise<boolean> {
  const snap = await db.collection(SURVEYS_COLLECTION).doc(checkInSurveyId(runId, groupId, sessionKey)).get();
  if (!snap.exists) return false;
  const stored = normalizeSurvey(snap.id, snap.data() ?? {});
  return isCheckIn(stored) && stored.audience.groupId === groupId;
}

/**
 * Which of a group's sessions ever had a check-in opened, by key, read in one
 * call: for the group's page, which does not offer to push the rest back a
 * week once a session has one. Nothing of any is read but that it exists.
 */
export async function checkInsOpened(db: Firestore, runId: string, groupId: string, sessionKeys: readonly string[]): Promise<Set<string>> {
  const keys = [...new Set(sessionKeys)];
  if (keys.length === 0) return new Set();
  const snaps = await db.getAll(...keys.map((key) => db.collection(SURVEYS_COLLECTION).doc(checkInSurveyId(runId, groupId, key))));
  const out = new Set<string>();
  snaps.forEach((snap, index) => {
    if (!snap.exists) return;
    const stored = normalizeSurvey(snap.id, snap.data() ?? {});
    if (isCheckIn(stored) && stored.audience.groupId === groupId) out.add(keys[index]);
  });
  return out;
}

/**
 * Whether the card may offer a check-in to open on this run: once the
 * opener's own question (`checkInProgrammeOf`) can be read. A run a
 * programme or an intake names is offered it, and so, as it always has been,
 * is a run neither names, which the opener refuses in a sentence that sends
 * the facilitator to an admin. A read that fails answers no: the register
 * still draws, with nothing to open, and the failure is logged.
 */
async function mayOpenOn(db: Firestore, runId: string): Promise<boolean> {
  try {
    await checkInProgrammeOf(db, runId);
    return true;
  } catch (err) {
    console.error("[check-ins] could not read the programme naming the run, so no check-in is offered", runId, err);
    return false;
  }
}

export async function checkInRegisterView(
  db: Firestore,
  input: { runId: string; group: CourseGroupDoc; sessionKey: string; now: Date },
): Promise<CheckInRegisterView | null> {
  const { runId, group, now } = input;
  const at = await readCheckInSession(db, runId, group, input.sessionKey);
  if (!at) return null;
  const { session, window } = at;
  const id = checkInSurveyId(runId, group.id, session.sessionKey);
  const snap = await db.collection(SURVEYS_COLLECTION).doc(id).get();
  const stored = snap.exists ? normalizeSurvey(snap.id, snap.data() ?? {}) : null;
  const survey = stored && isCheckIn(stored) && stored.audience.groupId === group.id ? stored : null;

  let card: CheckInCardView | null = null;
  if (survey && isOpen(survey, now)) {
    const people = await peopleOf(db, survey.id);
    const answered = people.filter((person) => person.answered).length;
    const of = people.length;
    const closesAt = survey.closesAt ?? now;
    card = {
      state: "open",
      sent: sentSoFarWords(answered, of),
      answered,
      of,
      closes: closesByItselfWords(closesAt, now),
      confirm: closeConfirmWords(answered, of),
      code: pageCodeShape(`/learn/${runId}/survey/${survey.id}`),
    };
  } else if (survey) {
    const count = await closedCount(db, survey);
    card = {
      state: "closed",
      heading: totalsHeadingWords(survey.audience.weekNumber, survey.checkIn.groupName || group.name),
      ...totalsLines(count),
    };
  } else if (window && !session.cancelled && windowState(window, now) === "now" && (await mayOpenOn(db, runId))) {
    // Who it would reach: the register's told rows, as the opener reads them.
    const [register, roster] = await Promise.all([
      readRegisterMarks(db, runId, group.id, session),
      loadToldRegisterMembers(db, runId, group.id, session.weekNumber),
    ]);
    if (register.held) {
      const facilitators = new Set(group.facilitatorUids);
      const counted = [...new Set(roster.members.map((member) => member.uid))].filter((uid) => !facilitators.has(uid)).sort();
      card = { state: "ready", closes: closesByItselfWords(window.closesAt, now), counted };
    }
  }

  let last: CheckInTotalsView | null = null;
  if (card === null || card.state !== "closed") {
    const sessions = at.sessions.map((each) => ({ sessionKey: each.sessionKey, startsAt: sessionInstants(each).startsAt }));
    const previous = await lastClosed(db, runId, group, sessions, session.sessionKey, now);
    if (previous) {
      last = { heading: totalsHeadingWords(previous.audience.weekNumber, previous.checkIn.groupName || group.name), ...totalsLines(await closedCount(db, previous)) };
    }
  }
  return { sessionKey: session.sessionKey, card, last };
}
