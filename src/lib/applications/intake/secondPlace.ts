import "server-only";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { sendSecondPlaceMessage } from "@/lib/email/intakeOutcome";
import { COURSE_AUDIT_COLLECTION } from "@/lib/firestore/courseAudit";
import { canRunTerm } from "../access";
import { holdingOf, isInTerm, placementFor } from "../decisions";
import { handOverBlocker } from "../handover/blocker";
import { hasActiveSeat, readRunIn } from "../handover/run";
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
  MESSAGE_TOO_LONG,
  SAY_YOUR_MESSAGE,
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
  inAGroupStill,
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
 * The person is emailed the admin's own message at that moment (the admin writes
 * it, pre-filled from a template, and presses send), and their own application
 * is not written: their page and their list go on speaking of the place
 * decision day told them about. The programme's hand-over, board and Publish then do what they do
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
 * A LEAD'S OWN DECISION IS NEVER LOST. What the programme's entry was when
 * the second place was given is kept beside the exception (`grants`, by
 * programme): nothing (the Accept is this one's own), the lead's Accept (left
 * exactly as it is), or a Pool or Decline (kept, and the Accept written over
 * it). Taking it back puts that back in the same transaction. An exception
 * written before this was kept reads as nothing found.
 *
 * TAKING ONE BACK is the same admin's act, with a reason, whenever the person
 * holds no ACTIVE seat on that programme's run: handed over and not yet in a
 * group, or taken off the run, it goes. It takes the programme out of the
 * exception (and the exception away once it names nothing), puts the entry
 * back as it was, and writes its own log line; the run's own row is left as
 * it is. While they are in a group of the run, they are taken off the run
 * first.
 *
 * Admin only (`canRunTerm`), asked of the session before anything is read.
 */

export type SecondPlaceView = {
  uid: string;
  name: string;
  /** The term's label, for the message the admin writes to them. */
  term: string;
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
    /** In an active seat on the programme's run: taken off the run first, then taken back here. */
    seated: boolean;
  }[];
  /** The form's other programmes, any of which a second place may be asked for. */
  choices: { programmeId: string; shortName: string }[];
};

/**
 * `mail` is set only by a give: whether the admin's message went, and when it did not, why in a few words, so the
 * admin is told and not only the log.
 */
export type SecondPlaceResult = { ok: true; secondPlace: SecondPlaceView; mail?: { sent: boolean; why: string | null } } | Refusal;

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
  const seated = await Promise.all(
    given.map(async (programmeId) => {
      const runId = own(form.programmes, programmeId)?.runId ?? null;
      if (!runId || !isId(runId)) return false;
      return hasActiveSeat(db, runId, uid);
    }),
  );
  // Each programme's own reason and giver; an exception from before those were kept has one of each for all.
  const grantOf = (programmeId: string) => {
    const grant = own(decision?.exception?.grants, programmeId);
    return { reason: grant?.reason ?? decision?.exception?.reason ?? "", setByUid: grant?.setByUid ?? decision?.exception?.setByUid ?? null };
  };
  const givers = [...new Set(given.flatMap((programmeId) => grantOf(programmeId).setByUid ?? []))];
  const names = givers.length > 0 ? await loadStaffNames(db, givers) : new Map<string, string>();
  return {
    ok: true,
    secondPlace: {
      uid,
      name: facts.name,
      term: form.round.label,
      holds: facts.holds ? { programmeId: facts.holds, shortName: shortOf(form, facts.holds) } : null,
      blocked: facts.blocked,
      given: given.map((programmeId, at) => {
        const grant = grantOf(programmeId);
        return {
          programmeId,
          shortName: shortOf(form, programmeId),
          by: grant.setByUid ? (names.get(grant.setByUid) ?? null) : null,
          reason: grant.reason,
          seated: seated[at],
        };
      }),
      choices: form.programmeIds
        .filter((programmeId) => programmeId !== facts.holds && !facts.exception.includes(programmeId) && programmeOn(form, programmeId))
        .map((programmeId) => ({ programmeId, shortName: shortOf(form, programmeId) })),
    },
  };
}

/**
 * `{ programmeId, reason }` to take one back, and `{ programmeId, reason, message }` to give one: the message is
 * the admin's own words to the person, required, checked before anything is read.
 */
export function parseSecondPlace(
  body: unknown,
  takingBack = false,
): { ok: true; programmeId: string; reason: string; message: string } | Refusal {
  const raw = (body && typeof body === "object" && !Array.isArray(body) ? body : {}) as Record<string, unknown>;
  if (!isId(raw.programmeId)) return refuse(400, CHOOSE_A_PROGRAMME);
  const reason = typeof raw.reason === "string" ? raw.reason.trim() : "";
  if (!reason) return refuse(400, takingBack ? SAY_WHY_BACK : SAY_WHY);
  if (reason.length > APPLICATION_LIMITS.exceptionReason) return refuse(400, REASON_TOO_LONG);
  const message = typeof raw.message === "string" ? raw.message.trim() : "";
  if (!takingBack) {
    if (!message) return refuse(400, SAY_YOUR_MESSAGE);
    if (message.length > 4_000) return refuse(400, MESSAGE_TOO_LONG);
  }
  return { ok: true, programmeId: raw.programmeId, reason, message: takingBack ? "" : message };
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

/**
 * Give one person a second place on `programmeId`, as the admin, with a reason AND the admin's own message to the
 * person, which is emailed at that moment, after the place is written. A blank message is refused and nothing is
 * written. A second give of the same place is refused by the transaction, so the message goes once.
 */
export async function giveSecondPlace(
  db: Firestore,
  user: SessionUser,
  roundId: string,
  uid: string,
  input: { programmeId: string; reason: string; message: string },
): Promise<SecondPlaceResult> {
  const first = await gate(db, user, roundId, uid);
  if (!first.ok) return first;
  const message = input.message.trim();
  if (!message) return refuse(400, SAY_YOUR_MESSAGE);
  if (message.length > 4_000) return refuse(400, MESSAGE_TOO_LONG);
  let mail: { to: string; programme: string; term: string } | null = null;

  const decRef = decisionRef(db, roundId, uid);
  const written = await db.runTransaction(async (tx): Promise<{ ok: true } | Refusal> => {
    mail = null;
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

    // What the programme's own entry is now, kept beside the exception so taking it back puts it back.
    // A lead's Accept is left exactly as it is; a Pool or a Decline is kept, and the Accept written over it;
    // no entry, and the Accept is this one's own.
    const entry = own(decision?.programmes, input.programmeId) ?? null;
    const before = entry === null ? null : entry.decision === "accept" ? "accept" : entry;
    const accept = {
      decision: "accept",
      poolReason: null,
      couldSuitProgrammeId: null,
      decidedByUid: user.uid,
      decidedAt: FieldValue.serverTimestamp(),
    };
    // Every programme the exception already names with no grant of its own (one written before grants were
    // kept) is given one from the exception's own reason and giver, in this write, before those are replaced:
    // each programme then reads its own whatever is given or taken back later.
    const held = decision?.exception ?? null;
    const older = held
      ? Object.fromEntries(
          facts.exception
            .filter((programmeId) => own(held.grants, programmeId) === undefined)
            .map((programmeId) => [programmeId, { reason: held.reason, setByUid: held.setByUid, setAt: held.setAt, before: null }]),
        )
      : {};
    tx.set(
      decRef,
      {
        roundId,
        uid,
        ...(before === "accept" ? {} : { programmes: { [input.programmeId]: accept } }),
        exception: {
          programmeIds: [...facts.exception, input.programmeId],
          reason: input.reason,
          setByUid: user.uid,
          setAt: FieldValue.serverTimestamp(),
          grants: {
            ...older,
            [input.programmeId]: {
              reason: input.reason,
              setByUid: user.uid,
              setAt: FieldValue.serverTimestamp(),
              before:
                before === null || before === "accept"
                  ? before
                  : {
                      decision: before.decision,
                      poolReason: before.poolReason,
                      couldSuitProgrammeId: before.couldSuitProgrammeId,
                      decidedByUid: before.decidedByUid,
                      decidedAt: before.decidedAt,
                    },
            },
          },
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
    mail = application.email ? { to: application.email, programme: programme.name, term: form.round.label } : null;
    return { ok: true };
  });
  if (!written.ok) return written;
  // The admin's own message, at the moment the place is given, so they are told before their Home shows it.
  const told = mail as { to: string; programme: string; term: string } | null;
  let delivery: { sent: boolean; why: string | null } = { sent: false, why: "they have no address on their application" };
  if (told) {
    try {
      const sent = await sendSecondPlaceMessage({ to: told.to, roundId, course: told.programme, term: told.term, message, actorUid: user.uid });
      delivery =
        sent.delivered.length > 0
          ? { sent: true, why: null }
          : { sent: false, why: sent.suppressed.length > 0 ? "that address is suppressed" : sent.held.length > 0 ? "mail is held on this copy of the site" : "no mail went" };
    } catch (err) {
      console.error("[second-place] the message did not go", roundId, err);
      delivery = { sent: false, why: "the mail service refused it" };
    }
  }
  const loaded = await loadSecondPlace(db, user, roundId, uid);
  return loaded.ok ? { ...loaded, mail: delivery } : loaded;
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
    // Refused only while they hold an active seat on the programme's run, read in this transaction.
    // Handed over with no seat, or taken off the run, the place is taken back here; the run's own row stays.
    const runId = own(form.programmes, input.programmeId)?.runId ?? null;
    if (runId && isId(runId) && (await hasActiveSeat(db, runId, uid, tx))) return refuse(409, inAGroupStill(shortName));
    const rest = exception.filter((programmeId) => programmeId !== input.programmeId);
    // What the second place found when it was given: nothing (its own Accept goes), the lead's Accept (left
    // as it is), or a Pool or Decline (put back, field for field). An exception from before grants were
    // kept reads as nothing found.
    const before = own(decision?.exception?.grants, input.programmeId)?.before ?? null;
    const entry =
      before === "accept"
        ? undefined
        : before === null
          ? FieldValue.delete()
          : {
              decision: before.decision,
              poolReason: before.poolReason,
              couldSuitProgrammeId: before.couldSuitProgrammeId,
              decidedByUid: before.decidedByUid,
              decidedAt: before.decidedAt,
            };
    tx.set(
      decRef,
      {
        roundId,
        uid,
        ...(entry === undefined ? {} : { programmes: { [input.programmeId]: entry } }),
        exception: rest.length > 0 ? { programmeIds: rest, grants: { [input.programmeId]: FieldValue.delete() } } : FieldValue.delete(),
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
