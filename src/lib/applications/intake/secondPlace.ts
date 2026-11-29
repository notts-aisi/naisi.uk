import "server-only";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { COURSE_AUDIT_COLLECTION } from "@/lib/firestore/courseAudit";
import { canRunTerm } from "../access";
import { holdingOf, isInTerm, placementFor } from "../decisions";
import { handOverBlocker } from "../handover/blocker";
import { hasRunRow, readRunIn } from "../handover/run";
import { APPLICATION_LIMITS, type ApplicationDoc, type DecisionDoc } from "../model";
import { isApplicationForm, isId, normaliseApplication, normaliseDecision, normaliseForm, type ApplicationForm } from "../normalise";
import { applicationRef, formRef, loadForm } from "../repo";
import { rankedProgrammes } from "../sections";
import { decisionRef } from "../staffRepo";
import {
  EXCEPTION_AUDIT_KIND,
  EXCEPTION_TAKEN_BACK_AUDIT_KIND,
  exceptionSentence,
  exceptionTakenBackSentence,
} from "../review/audit";
import { loadStaffNames } from "../review/load";
import { own, programmeOn } from "../review/own";
import { UNNAMED_STAFF, applicantName, firstWord } from "../review/people";
import { NOT_FOUND, OWN_APPLICATION, closedToStaffWrites, refuse } from "../review/refusals";
import type { Refusal } from "../review/types";
import {
  CHOOSE_A_PROGRAMME,
  NOT_ON_THE_FORM,
  NOT_YET_DECISION_DAY,
  ONLY_ADMINS_SECOND_PLACE,
  REASON_TOO_LONG,
  SAY_WHY,
  SAY_WHY_BACK,
  alreadyHolds,
  alreadySecond,
  hasWithdrawn,
  holdsNoPlace,
  notASecondPlace,
  onTheRunAlready,
  rankedAbove,
  runCannotTake,
} from "./secondPlaceWords";

export { ONLY_ADMINS_SECOND_PLACE };

/**
 * A SECOND PLACE: an admin's named exception to one place a term, given and
 * taken back from the box beside a person's application once decisions have
 * gone out (where the Placement box stood before decision day).
 *
 * WHAT IT IS. One place a term is the rule (`placementFor` in
 * `../decisions`). An exception names further programmes a person holds a
 * place on beside the one their own ranking gives them, and every reader of
 * who holds a place reads it already (`placesHeld`, `holdingOf`): the
 * hand-over, the programme's Course run panel, its board, Publish and the
 * counts. So giving one writes exactly what those readers read, and nothing
 * else, in one transaction:
 *
 *  - on the decision document, an Accept for the programme in the decision
 *    route's own shape, and the exception naming it beside any it named
 *    already, with the reason and who gave it;
 *  - one line in the course log (`application-exception`), naming nobody.
 *
 * Nothing is emailed and the person's own application is not written: their
 * page and their list go on speaking of the place decision day told them
 * about. The programme's hand-over, board and Publish then do what they do
 * for anybody who holds a place there.
 *
 * WHAT IS REFUSED, each in a sentence that says what can be done instead:
 * decisions not yet sent; their own application; a form archived, a draft or
 * cancelled; a person who has withdrawn, or who holds no place by their own
 * ranking (an exception is read only beside one); the programme they hold,
 * one an exception already names, one not on the form, or one they ranked
 * ABOVE the place they hold (an Accept there would move their place rather
 * than add one, because the place their ranking gives them is the highest
 * one that accepted them); a programme whose run cannot take people, in the
 * hand-over's own words (`handOverBlocker`). Ranking a programme lower makes
 * no difference to any of it.
 *
 * TAKING ONE BACK is the same admin's act, with a reason, and only while the
 * person has no row on that programme's run: it takes the programme out of
 * the exception (and the exception away once it names nothing) and removes
 * the Accept this wrote, and writes its own log line. Once they are on the
 * run, a place is taken back where the run's places are: Take off the run on
 * the programme's Groups tab.
 *
 * Admin only (`canRunTerm`), asked of the session before anything is read.
 */

export type SecondPlaceView = {
  uid: string;
  name: string;
  /** The place their own ranking gives them, or null when they hold none. */
  holds: { programmeId: string; shortName: string } | null;
  /** Why nothing can be given now (withdrawn, no place), or null. */
  blocked: string | null;
  /** Each second place, in the order it was given. */
  given: {
    programmeId: string;
    shortName: string;
    /** Who gave the exception, by first name. */
    by: string | null;
    reason: string;
    /** On the programme's run already: taken back from its Groups tab, not here. */
    onRun: boolean;
  }[];
  /** The form's other programmes, any of which a second place may be asked for. */
  choices: { programmeId: string; shortName: string }[];
};

export type SecondPlaceResult = { ok: true; secondPlace: SecondPlaceView } | Refusal;

/** What one application and its decisions say about places, read the same way by the view and the writers. */
function placeFacts(form: ApplicationForm, application: ApplicationDoc, decision: DecisionDoc | null) {
  const ranked = application.sent ? rankedProgrammes(form, application.sent).map((programme) => programme.id) : [];
  const name = application.sent ? applicantName(application.sent.aboutYou, application.displayName) : "They";
  const inTerm = isInTerm(application);
  const placement = placementFor(ranked, decision);
  const holding = holdingOf({ uid: application.uid, ranked, decision, application }, new Set(form.programmeIds));
  const holds = inTerm && placement !== null && holding.places.includes(placement) ? placement : null;
  const blocked = !inTerm ? hasWithdrawn(name) : holds === null ? holdsNoPlace(name) : null;
  const exception = decision?.exception?.programmeIds ?? [];
  return { ranked, name, holds, blocked, exception };
}

const shortOf = (form: ApplicationForm, programmeId: string) => programmeOn(form, programmeId)?.shortName ?? programmeId;

/** One person's second places, for an admin, once decisions have gone out. */
export async function loadSecondPlace(db: Firestore, user: SessionUser, roundId: string, uid: string): Promise<SecondPlaceResult> {
  if (!canRunTerm(user)) return refuse(403, ONLY_ADMINS_SECOND_PLACE);
  if (!isId(roundId) || !isId(uid)) return NOT_FOUND;
  // Never about the admin themselves, as with every decision about an application.
  if (uid === user.uid) return NOT_FOUND;
  const form = await loadForm(db, roundId);
  if (!form) return NOT_FOUND;
  if (form.decisionsSentAt === null) return refuse(409, NOT_YET_DECISION_DAY);
  const [appSnap, decSnap] = await Promise.all([applicationRef(db, roundId, uid).get(), decisionRef(db, roundId, uid).get()]);
  const application = appSnap.exists ? normaliseApplication(appSnap.id, appSnap.data(), form.round.availabilityGrid) : null;
  if (!application?.sent) return NOT_FOUND;
  const decision = decSnap.exists ? normaliseDecision(decSnap.id, decSnap.data()) : null;
  const facts = placeFacts(form, application, decision);

  const given = facts.exception.filter((programmeId) => programmeOn(form, programmeId) !== null);
  const runRows = await Promise.all(
    given.map(async (programmeId) => {
      const runId = own(form.programmes, programmeId)?.runId ?? null;
      if (!runId || !isId(runId)) return false;
      return hasRunRow(db, runId, uid);
    }),
  );
  const setBy = decision?.exception?.setByUid ?? null;
  const names = setBy ? await loadStaffNames(db, [setBy]) : new Map<string, string>();
  return {
    ok: true,
    secondPlace: {
      uid,
      name: facts.name,
      holds: facts.holds ? { programmeId: facts.holds, shortName: shortOf(form, facts.holds) } : null,
      blocked: facts.blocked,
      given: given.map((programmeId, at) => ({
        programmeId,
        shortName: shortOf(form, programmeId),
        by: setBy ? (names.get(setBy) ?? null) : null,
        reason: decision?.exception?.reason ?? "",
        onRun: runRows[at],
      })),
      choices: form.programmeIds
        .filter((programmeId) => programmeId !== facts.holds && !facts.exception.includes(programmeId) && programmeOn(form, programmeId))
        .map((programmeId) => ({ programmeId, shortName: shortOf(form, programmeId) })),
    },
  };
}

/** `{ programmeId, reason }`, checked before anything is read. */
export function parseSecondPlace(body: unknown, takingBack = false): { ok: true; programmeId: string; reason: string } | Refusal {
  const raw = (body && typeof body === "object" && !Array.isArray(body) ? body : {}) as Record<string, unknown>;
  if (!isId(raw.programmeId)) return refuse(400, CHOOSE_A_PROGRAMME);
  const reason = typeof raw.reason === "string" ? raw.reason.trim() : "";
  if (!reason) return refuse(400, takingBack ? SAY_WHY_BACK : SAY_WHY);
  if (reason.length > APPLICATION_LIMITS.exceptionReason) return refuse(400, REASON_TOO_LONG);
  return { ok: true, programmeId: raw.programmeId, reason };
}

const actorNameOf = (user: SessionUser) => (user.displayName ?? "").trim() || UNNAMED_STAFF;

/** Everything a writer checks first, outside its transaction: the session, the form, and its own application. */
async function gate(db: Firestore, user: SessionUser, roundId: string, uid: string): Promise<{ ok: true } | Refusal> {
  if (!canRunTerm(user)) return refuse(403, ONLY_ADMINS_SECOND_PLACE);
  if (uid === user.uid) return refuse(403, OWN_APPLICATION);
  const form = await loadForm(db, roundId);
  if (!form) return NOT_FOUND;
  const closed = closedToStaffWrites(form);
  if (closed) return refuse(409, closed);
  if (form.decisionsSentAt === null) return refuse(409, NOT_YET_DECISION_DAY);
  return { ok: true };
}

/** Give one person a second place on `programmeId`, as the admin, with a reason. Emails nobody. */
export async function giveSecondPlace(
  db: Firestore,
  user: SessionUser,
  roundId: string,
  uid: string,
  input: { programmeId: string; reason: string },
): Promise<SecondPlaceResult> {
  const first = await gate(db, user, roundId, uid);
  if (!first.ok) return first;

  const decRef = decisionRef(db, roundId, uid);
  const written = await db.runTransaction(async (tx): Promise<{ ok: true } | Refusal> => {
    const [roundSnap, appSnap, decSnap] = await Promise.all([tx.get(formRef(db, roundId)), tx.get(applicationRef(db, roundId, uid)), tx.get(decRef)]);
    if (!roundSnap.exists || !isApplicationForm(roundSnap.data())) return NOT_FOUND;
    const form = normaliseForm(roundSnap.id, roundSnap.data());
    if (form.decisionsSentAt === null) return refuse(409, NOT_YET_DECISION_DAY);
    const application = appSnap.exists ? normaliseApplication(appSnap.id, appSnap.data(), form.round.availabilityGrid) : null;
    if (!application?.sent) return NOT_FOUND;
    const decision = decSnap.exists ? normaliseDecision(decSnap.id, decSnap.data()) : null;
    const facts = placeFacts(form, application, decision);
    if (facts.blocked || facts.holds === null) return refuse(409, facts.blocked ?? holdsNoPlace(facts.name));

    const programme = programmeOn(form, input.programmeId);
    if (!programme || !form.programmeIds.includes(input.programmeId)) return refuse(409, NOT_ON_THE_FORM);
    if (input.programmeId === facts.holds) return refuse(409, alreadyHolds(programme.shortName));
    if (facts.exception.includes(input.programmeId)) return refuse(409, alreadySecond(programme.shortName));
    const at = facts.ranked.indexOf(input.programmeId);
    if (at !== -1 && at < facts.ranked.indexOf(facts.holds)) {
      return refuse(409, rankedAbove(programme.shortName, shortOf(form, facts.holds)));
    }
    // The hand-over's own answer about the programme's run, read in this transaction.
    const run = programme.runId && isId(programme.runId) ? await readRunIn(tx, db, programme.runId) : null;
    const blocked = handOverBlocker(form, programme, run);
    if (blocked) return refuse(409, runCannotTake(programme.shortName, blocked));

    // The decision route's own shape for an Accept, and the exception the readers read beside it.
    tx.set(
      decRef,
      {
        roundId,
        uid,
        programmes: {
          [input.programmeId]: {
            decision: "accept",
            poolReason: null,
            couldSuitProgrammeId: null,
            decidedByUid: user.uid,
            decidedAt: FieldValue.serverTimestamp(),
          },
        },
        exception: {
          programmeIds: [...facts.exception, input.programmeId],
          reason: input.reason,
          setByUid: user.uid,
          setAt: FieldValue.serverTimestamp(),
        },
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
    tx.create(db.collection(COURSE_AUDIT_COLLECTION).doc(), {
      kind: EXCEPTION_AUDIT_KIND,
      runId: "",
      groupId: null,
      subjectUid: uid,
      actorUid: user.uid,
      actorName: actorNameOf(user),
      targetLabel: `${form.round.label} · ${programme.shortName}`,
      // Who it is about is `subjectUid`, and nothing on this row names them: see `../review/audit.ts`.
      detail: exceptionSentence({ actorName: firstWord(actorNameOf(user)), programmeName: programme.shortName, reason: input.reason }),
      roundId,
      programmeId: input.programmeId,
      reason: input.reason,
      at: FieldValue.serverTimestamp(),
    });
    return { ok: true };
  });
  if (!written.ok) return written;
  return loadSecondPlace(db, user, roundId, uid);
}

/** Take a second place back, while its person has no row on the programme's run. Emails nobody. */
export async function takeSecondPlaceBack(
  db: Firestore,
  user: SessionUser,
  roundId: string,
  uid: string,
  input: { programmeId: string; reason: string },
): Promise<SecondPlaceResult> {
  const first = await gate(db, user, roundId, uid);
  if (!first.ok) return first;

  const decRef = decisionRef(db, roundId, uid);
  const written = await db.runTransaction(async (tx): Promise<{ ok: true } | Refusal> => {
    const [roundSnap, appSnap, decSnap] = await Promise.all([tx.get(formRef(db, roundId)), tx.get(applicationRef(db, roundId, uid)), tx.get(decRef)]);
    if (!roundSnap.exists || !isApplicationForm(roundSnap.data())) return NOT_FOUND;
    const form = normaliseForm(roundSnap.id, roundSnap.data());
    const application = appSnap.exists ? normaliseApplication(appSnap.id, appSnap.data(), form.round.availabilityGrid) : null;
    if (!application?.sent) return NOT_FOUND;
    const decision = decSnap.exists ? normaliseDecision(decSnap.id, decSnap.data()) : null;
    const exception = decision?.exception?.programmeIds ?? [];
    const shortName = shortOf(form, input.programmeId);
    if (!exception.includes(input.programmeId)) return refuse(409, notASecondPlace(shortName));
    const runId = own(form.programmes, input.programmeId)?.runId ?? null;
    if (runId && isId(runId) && (await hasRunRow(db, runId, uid, tx))) return refuse(409, onTheRunAlready(shortName));
    const rest = exception.filter((programmeId) => programmeId !== input.programmeId);
    tx.set(
      decRef,
      {
        roundId,
        uid,
        // The Accept this feature wrote beside the exception, and the programme out of the exception.
        programmes: { [input.programmeId]: FieldValue.delete() },
        exception: rest.length > 0 ? { programmeIds: rest } : FieldValue.delete(),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
    tx.create(db.collection(COURSE_AUDIT_COLLECTION).doc(), {
      kind: EXCEPTION_TAKEN_BACK_AUDIT_KIND,
      runId: "",
      groupId: null,
      subjectUid: uid,
      actorUid: user.uid,
      actorName: actorNameOf(user),
      targetLabel: `${form.round.label} · ${shortName}`,
      detail: exceptionTakenBackSentence({ actorName: firstWord(actorNameOf(user)), programmeName: shortName, reason: input.reason }),
      roundId,
      programmeId: input.programmeId,
      reason: input.reason,
      at: FieldValue.serverTimestamp(),
    });
    return { ok: true };
  });
  if (!written.ok) return written;
  return loadSecondPlace(db, user, roundId, uid);
}
