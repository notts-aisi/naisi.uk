import "server-only";
import { FieldValue, type Firestore, type Transaction } from "firebase-admin/firestore";
import type { AvailabilityMask } from "@/lib/admissions/availability";
import { AvailabilityError, campusSaveOf, saveCampuses, saveUsualWeek } from "../../availability/store";
import { AVAILABILITY_GRID, normaliseAvailability } from "../../availability/model";
import { AVAILABILITY_COLLECTION, availabilityId } from "../collections";
import { aboutYouFromAccount } from "../../applicant/account";
import { JOIN_FIRST } from "../../applicant/join";
import { isId, own } from "../../keys";
import type { AboutYou } from "../../model";
import {
  INTAKE_APPLICATIONS_COLLECTION,
  INTAKE_SETTINGS_COLLECTION,
  SAVED_ANSWERS_COLLECTION,
  TERM_RANKINGS_COLLECTION,
  intakeApplicationId,
  intakeSettingsId,
  isIdPart,
  savedAnswersId,
  termRankingId,
} from "../collections";
import type { FormSet } from "../formModel";
import { lockStateOf } from "../formNormalise";
import { normaliseIntakeSettings } from "../normalise";
import { formRef } from "../../repo";
import { termRefusesWrites } from "../writable";
import { cleanAnswer } from "./answers";
import { loadApplyContext, readerOf, type ApplyContext, type Reader } from "./context";
import {
  ALREADY_SENT,
  APPLY_LIMITS,
  FINISH_JOINING_FIRST,
  NOT_STARTED,
  NO_SUCH_FORM,
  NOT_YOUR_ORDER,
  NO_LONGER_FITS,
  ORDER_CLOSED,
  NO_SUCH_SECTION,
  SETTINGS_UNREADABLE,
  TERM_UNREADABLE,
  type AnswerValue,
  type IntakeApplicationDoc,
  type SavedAnswer,
  type SavedAnswersDoc,
  type SharedSnapshot,
  type TermRankingDoc,
} from "./model";
import { normaliseIntakeApplication, normaliseSavedAnswers, normaliseTermRanking } from "./normalise";
import { applySections, computeProgress, askedQuestions, type Problem, type Progress } from "./progress";
import { intakeTaking } from "./window";
import { intakeViewOf } from "../view";
import { normalizeCourseRun } from "@/lib/firestore/courses";
import type { CampusList, MainCampus } from "@/lib/courses/campus";
import type { CampusSave } from "../../availability/model";

/**
 * READING AND WRITING ONE PERSON'S APPLICATION TO ONE INTAKE of a per-course
 * term: starting and saving it, putting their courses in order, and sending.
 *
 * EVERY FUNCTION TAKES THE ACCOUNT ID and builds the ids of the records from
 * it. A route passes the session's, never a request's, so there is no id a
 * caller can change to reach somebody else's record.
 *
 * ## One transaction, and everything decided inside it
 *
 * A writer reads the term, the intake and the records it needs, then decides
 * (who, whether the term takes writes, whether the intake is taking
 * applications NOW, whether the application has been sent) from what it read,
 * and only then writes. A refusal is {@link ApplyRefusal}: one plain sentence
 * and a status.
 *
 * ## The lock
 *
 * Every writer reads the application inside its transaction and refuses once
 * it reads as sent (`wasSent`: sent in any way the stored document can say
 * so, so a stage that cannot be read counts as sent for this). A saved answer
 * changed later never changes a sent application, because the application
 * holds its own snapshot of what it was sent with.
 */

/** A request that cannot be honoured, with the sentence to say and the status to answer with. */
export class ApplyRefusal extends Error {
  status: number;
  extra: Record<string, unknown>;
  constructor(status: number, message: string, extra: Record<string, unknown> = {}) {
    super(message);
    this.name = "ApplyRefusal";
    this.status = status;
    this.extra = extra;
  }
}

/** The caller, as the session says: the uid, the address and the name never come from a request. */
export type Applicant = { uid: string; email: string | null; role: string; displayName: string | null };

export type Account = { about: AboutYou; joined: boolean; displayName: string; role: string };

export async function readAccount(reader: Reader, db: Firestore, uid: string): Promise<Account> {
  const snap = await reader.doc(db.collection("users").doc(uid));
  const data = snap.exists ? snap.data() : null;
  const displayName = typeof data?.displayName === "string" ? data.displayName.trim() : "";
  return { about: aboutYouFromAccount(data), joined: snap.exists, displayName, role: typeof data?.role === "string" ? data.role : "" };
}

// ---------------------------------------------------------------------------
// What a person holds
// ---------------------------------------------------------------------------

/**
 * An invitation record that is no application any more: the person declined it, or its result was withdrawn (or
 * cannot be read). It is left out of the order a person must put their courses in and out of the lists of what they
 * have applied to. A live invitation (unanswered or accepted) is not dead.
 */
export const isDeadInvitation = (application: Pick<IntakeApplicationDoc, "via" | "result" | "reply">): boolean =>
  application.via === "invitation" && (application.result === null || application.reply?.answer === "declined");

/** Everything of the person's own the screens and the send read, from one set of reads. */
export type OwnState = {
  application: IntakeApplicationDoc | null;
  saved: SavedAnswersDoc;
  week: string[];
  /** The person's main campus, kept with their week, or null while they have not said. */
  mainCampus: MainCampus | null;
  /** Where else they can get to on weekdays, and where at weekends, each null while not said. */
  weekdayCampuses: CampusList;
  weekendCampuses: CampusList;
  ranking: TermRankingDoc | null;
  /** The person's applications to the OTHER intakes of the term, by intake id. */
  others: Map<string, IntakeApplicationDoc>;
};

/** The refs a person's state is read from, built from the session's uid alone. */
export function ownRefs(db: Firestore, ctx: Pick<ApplyContext, "termId" | "intakeId" | "term">, uid: string) {
  return {
    application: db.collection(INTAKE_APPLICATIONS_COLLECTION).doc(intakeApplicationId(ctx.termId, ctx.intakeId, uid)),
    saved: db.collection(SAVED_ANSWERS_COLLECTION).doc(savedAnswersId(uid)),
    availability: db.collection(AVAILABILITY_COLLECTION).doc(availabilityId(uid)),
    ranking: db.collection(TERM_RANKINGS_COLLECTION).doc(termRankingId(ctx.termId, uid)),
    others: ctx.term.programmeIds
      .filter((id) => id !== ctx.intakeId)
      .map((id) => ({
        intakeId: id,
        ref: db.collection(INTAKE_APPLICATIONS_COLLECTION).doc(intakeApplicationId(ctx.termId, id, uid)),
      })),
  };
}

export async function readOwnState(db: Firestore, reader: Reader, ctx: ApplyContext, uid: string): Promise<OwnState> {
  const refs = ownRefs(db, ctx, uid);
  const [appSnap, savedSnap, weekSnap, rankSnap, ...otherSnaps] = await reader.docs([
    refs.application,
    refs.saved,
    refs.availability,
    refs.ranking,
    ...refs.others.map((other) => other.ref),
  ]);
  const availability = normaliseAvailability(weekSnap.exists ? weekSnap.data() : null);
  const others = new Map<string, IntakeApplicationDoc>();
  refs.others.forEach((other, at) => {
    const snap = otherSnaps[at];
    if (!snap?.exists) return;
    const read = normaliseIntakeApplication(snap.id, snap.data());
    if (read && !isDeadInvitation(read)) others.set(other.intakeId, read);
  });
  return {
    application: appSnap.exists ? normaliseIntakeApplication(appSnap.id, appSnap.data()) : null,
    saved: normaliseSavedAnswers(uid, savedSnap.exists ? savedSnap.data() : null),
    week: [...availability.usualWeek.days],
    mainCampus: availability.mainCampus,
    weekdayCampuses: availability.weekdayCampuses,
    weekendCampuses: availability.weekendCampuses,
    ranking: rankSnap.exists ? normaliseTermRanking(rankSnap.id, rankSnap.data()) : null,
    others,
  };
}

/** Whether this person's applications in the term are more than one, counting this one. */
export const needsRanking = (state: Pick<OwnState, "others">): boolean => state.others.size >= 1;

/** Whether the ranking puts every one of these intakes in a place. */
export function rankingCovers(ranking: TermRankingDoc | null, intakeIds: readonly string[]): boolean {
  if (!ranking) return false;
  return intakeIds.every((id) => own(ranking.places, id) !== undefined);
}

/** The intakes the person has an application to, this one included, in the order they chose, then the term's. */
export function rankedIntakes(ctx: Pick<ApplyContext, "intakeId" | "term">, state: Pick<OwnState, "others" | "ranking">): string[] {
  const applied = ctx.term.programmeIds.filter((id) => id === ctx.intakeId || state.others.has(id));
  const placeOf = (id: string) => ((state.ranking ? own(state.ranking.places, id) : undefined) ?? Number.POSITIVE_INFINITY);
  return [...applied].sort((a, b) => placeOf(a) - placeOf(b) || applied.indexOf(a) - applied.indexOf(b));
}

/** The progress of this person's application, from what they hold. */
export function progressOf(ctx: ApplyContext, state: OwnState): Progress {
  const applied = [ctx.intakeId, ...state.others.keys()];
  return computeProgress({
    sections: applySections(ctx.sets, ctx.intakeId),
    answers: state.application?.answers ?? {},
    sharedHeld: state.saved.answers,
    week: state.week,
    mainCampus: state.mainCampus,
    needsRanking: needsRanking(state),
    ranked: rankingCovers(state.ranking, applied),
  });
}

// ---------------------------------------------------------------------------
// The first checks every writer makes
// ---------------------------------------------------------------------------

/**
 * Whether this intake is one the caller may not know of: its switch is `draft` and they have no application of their
 * own on it (somebody invited, or who started while it was open, has one). Reads the caller's own record only, and
 * only for a draft.
 */
export async function draftIsHiddenFrom(db: Firestore, reader: Reader, context: ApplyContext, uid: string): Promise<boolean> {
  if (context.entry.applications !== "draft") return false;
  if (!isIdPart(uid)) return true;
  const own = await reader.doc(db.collection(INTAKE_APPLICATIONS_COLLECTION).doc(intakeApplicationId(context.termId, context.intakeId, uid)));
  return !own.exists;
}

/**
 * Read the context and refuse, in one sentence each, when the term takes no
 * writes or the intake takes no applications at this instant. Asked inside the
 * transaction of every writer that starts or changes an application.
 */
export async function openContext(
  db: Firestore,
  reader: Reader,
  termId: string,
  intakeId: string,
  now: Date,
  { needsTaking, uid }: { needsTaking: boolean; uid: string },
): Promise<ApplyContext> {
  const loaded = await loadApplyContext(db, reader, termId, intakeId, now);
  if (!loaded.ok) throw new ApplyRefusal(loaded.status, loaded.error);
  const { context } = loaded;
  // An intake that was never switched on is no intake to somebody with no application on it: the answer is the one a
  // missing id gets, as the page's is.
  if (await draftIsHiddenFrom(db, reader, context, uid)) throw new ApplyRefusal(404, NO_SUCH_FORM);
  const closed = termRefusesWrites(context.stored);
  if (closed) throw new ApplyRefusal(409, closed);
  if (needsTaking) {
    const taking = intakeTaking(context.view, now);
    if (!taking.ok) throw new ApplyRefusal(403, taking.sentence);
  }
  return context;
}

function setOf(ctx: ApplyContext, setId: string): FormSet | null {
  if (!isId(setId)) return null;
  const set = ctx.sets.find((each) => each.id === setId) ?? null;
  if (!set) return null;
  if (set.scope.kind === "intake" && set.scope.intakeId !== ctx.intakeId) return null;
  return set;
}

// ---------------------------------------------------------------------------
// Saving
// ---------------------------------------------------------------------------

export type SaveBody =
  | { kind: "start" }
  | { kind: "answers"; setId: string; answers: Record<string, unknown> }
  | { kind: "week"; days: unknown }
  | { kind: "campus"; campus: unknown; weekdayCampuses?: unknown; weekendCampuses?: unknown };

/** What a save found: whether it started the application. */
export type Saved = { created: boolean };

/** A new application's document, as it is first written. Never carries a result or a reply. */
function newApplication(ctx: ApplyContext, user: Applicant, account: Account) {
  return {
    termId: ctx.termId,
    intakeId: ctx.intakeId,
    courseId: ctx.entry.courseId,
    uid: user.uid,
    email: user.email ?? "",
    displayName: account.displayName || user.displayName?.trim() || account.about.preferredName,
    via: "form",
    stage: "started",
    answers: {},
    sharedSnapshot: null,
    sentAt: null,
    afterDeadline: false,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  };
}

/** The saved answers with `incoming` applied, the oldest dropped if there are too many. Null values remove. */
function mergedSaved(
  current: Record<string, SavedAnswer>,
  incoming: ReadonlyMap<string, AnswerValue | null>,
  now: Date,
): Record<string, { value: AnswerValue; updatedAt: Date }> {
  const out: Record<string, { value: AnswerValue; updatedAt: Date }> = {};
  for (const [id, entry] of Object.entries(current)) out[id] = { value: entry.value, updatedAt: entry.updatedAt ?? new Date(0) };
  for (const [id, value] of incoming) {
    if (value === null) delete out[id];
    else out[id] = { value, updatedAt: now };
  }
  const entries = Object.entries(out);
  if (entries.length > APPLY_LIMITS.maxSavedAnswers) {
    entries.sort((a, b) => b[1].updatedAt.getTime() - a[1].updatedAt.getTime());
    return Object.fromEntries(entries.slice(0, APPLY_LIMITS.maxSavedAnswers));
  }
  return out;
}

/**
 * Save one thing of the caller's application: start it, answer a section,
 * paint their usual week, or say where they can get to (their main campus and
 * the campuses they tick for weekdays and weekends, kept with the week, on the
 * person). The first of any of them CREATES the application, and only while
 * the intake is taking applications; once it has been sent, none of them
 * changes anything.
 */
export async function saveIntakeApplication(
  db: Firestore,
  user: Applicant,
  termId: string,
  intakeId: string,
  body: SaveBody,
  now: Date,
): Promise<Saved> {
  return db.runTransaction(async (tx: Transaction) => {
    const reader = readerOf(db, tx);
    const ctx = await openContext(db, reader, termId, intakeId, now, { needsTaking: true, uid: user.uid });
    const refs = ownRefs(db, ctx, user.uid);
    const [appSnap, savedSnap, accountRead, weekSnap] = await Promise.all([
      reader.doc(refs.application),
      body.kind === "answers" ? reader.doc(refs.saved) : Promise.resolve(null),
      readAccount(reader, db, user.uid),
      // A new main campus leaves the weekday list as stored, so a campus save reads the person's record first.
      body.kind === "campus" ? reader.doc(refs.availability) : Promise.resolve(null),
    ]);
    const existing = appSnap.exists ? normaliseIntakeApplication(appSnap.id, appSnap.data()) : null;
    if (appSnap.exists && (!existing || existing.wasSent)) throw new ApplyRefusal(409, ALREADY_SENT);
    // An account that has not finished joining cannot START an application. Somebody who already has one is not
    // locked out of it: only the first create is refused.
    if (!appSnap.exists && !accountRead.joined) throw new ApplyRefusal(409, FINISH_JOINING_FIRST);

    let toSaved: Record<string, { value: AnswerValue; updatedAt: Date }> | null = null;
    let toApplication: { setId: string; answers: Record<string, AnswerValue> } | null = null;
    let toCampus: CampusSave | null = null;

    if (body.kind === "campus") {
      // One of the three real campuses: Online is no main campus, and nothing else is a campus. Each list as ticked,
      // anything not a campus dropped; a list the body does not carry stays as it was.
      try {
        toCampus = campusSaveOf({ campus: body.campus, weekdayCampuses: body.weekdayCampuses, weekendCampuses: body.weekendCampuses });
      } catch (err) {
        if (err instanceof AvailabilityError) throw new ApplyRefusal(err.status, err.message);
        throw err;
      }
    }

    if (body.kind === "answers") {
      const set = setOf(ctx, body.setId);
      if (!set) throw new ApplyRefusal(404, NO_SUCH_SECTION);
      const given = new Map<string, AnswerValue | null>();
      for (const question of askedQuestions(set)) {
        if (!Object.hasOwn(body.answers, question.id)) continue;
        const cleaned = cleanAnswer(question, own(body.answers, question.id));
        if (!cleaned.ok) throw new ApplyRefusal(400, cleaned.error, { questionId: question.id });
        given.set(question.id, cleaned.value);
      }
      if (set.scope.kind === "shared") {
        const current = normaliseSavedAnswers(user.uid, savedSnap?.exists ? savedSnap.data() : null);
        toSaved = mergedSaved(current.answers, given, now);
      } else {
        const current = (existing ? own(existing.answers, set.id) : undefined) ?? {};
        const next: Record<string, AnswerValue> = { ...current };
        for (const [id, value] of given) {
          if (value === null) delete next[id];
          else next[id] = value;
        }
        const others = existing ? Object.entries(existing.answers).filter(([id]) => id !== set.id).reduce((n, [, map]) => n + Object.keys(map).length, 0) : 0;
        if (others + Object.keys(next).length > APPLY_LIMITS.maxAnswersPerApplication) {
          throw new ApplyRefusal(400, "That is more answers than an application holds.");
        }
        toApplication = { setId: set.id, answers: next };
      }
    }

    // Everything is read: now the writes, and only these.
    if (body.kind === "week") {
      try {
        await saveUsualWeek(db, user.uid, { days: body.days as string[] }, { tx, now });
      } catch (err) {
        if (err instanceof AvailabilityError) throw new ApplyRefusal(err.status, err.message);
        throw err;
      }
    }
    if (toCampus) {
      const current = normaliseAvailability(weekSnap?.exists ? weekSnap.data() : null);
      await saveCampuses(db, user.uid, current, toCampus, { tx, now });
    }
    if (toSaved) {
      tx.set(refs.saved, { uid: user.uid, answers: toSaved, updatedAt: FieldValue.serverTimestamp() });
    }
    if (!existing) {
      const fresh = newApplication(ctx, user, accountRead);
      tx.create(refs.application, toApplication ? { ...fresh, answers: { [toApplication.setId]: toApplication.answers } } : fresh);
    } else if (toApplication) {
      tx.update(refs.application, {
        [`answers.${toApplication.setId}`]: toApplication.answers,
        updatedAt: FieldValue.serverTimestamp(),
      });
    } else {
      tx.update(refs.application, { updatedAt: FieldValue.serverTimestamp() });
    }
    return { created: !existing };
  });
}

// ---------------------------------------------------------------------------
// The order
// ---------------------------------------------------------------------------

/** Whether at least one of these intakes of the term takes applications now, each read as the page and the send read it. */
async function anyTakesApplications(
  db: Firestore,
  reader: Reader,
  ctx: ApplyContext,
  intakeIds: readonly string[],
  now: Date,
): Promise<boolean> {
  const entries = intakeIds.map((id) => [id, own(ctx.term.programmes, id)] as const);
  const runRefs = entries.flatMap(([, entry]) => (entry?.runId && isId(entry.runId) ? [db.collection("courseRuns").doc(entry.runId)] : []));
  const runSnaps = await reader.docs(runRefs);
  const runs = new Map<string, { id: string; status: ReturnType<typeof normalizeCourseRun>["status"]; startDate: string }>();
  for (const snap of runSnaps) {
    if (!snap.exists) continue;
    const run = normalizeCourseRun(snap.id, snap.data() ?? {});
    runs.set(run.id, { id: run.id, status: run.status, startDate: run.startDate });
  }
  for (const [id, entry] of entries) {
    if (!entry) continue;
    const view = intakeViewOf({ kind: "per-course", term: ctx.term }, id, entry.runId ? (runs.get(entry.runId) ?? null) : null, now);
    if (view && intakeTaking(view, now).ok) return true;
  }
  return false;
}

/**
 * Put the caller's applications in the order they would rather do them in.
 * One ranking per person per term, whichever application they are on: it is
 * written here and read by every application of theirs that term. It asks for
 * every course they have applied to, once each, and nothing else.
 *
 * It is held to the live check, over every course the order spans: the order
 * may change while AT LEAST ONE of the person's applications on this term, sent
 * or not, is on an intake that still takes applications (read now, from the
 * stored term and the intakes' runs, inside the transaction), and never on a
 * term that is archived or being destroyed. A person whose every course has
 * closed, or is joined by invitation, can no longer reorder them. It changes
 * no application: each is read, and none is written.
 */
export async function saveRanking(
  db: Firestore,
  user: Applicant,
  termId: string,
  intakeId: string,
  chosen: readonly unknown[],
  now: Date,
): Promise<{ order: string[] }> {
  return db.runTransaction(async (tx: Transaction) => {
    const reader = readerOf(db, tx);
    const ctx = await openContext(db, reader, termId, intakeId, now, { needsTaking: false, uid: user.uid });
    const state = await readOwnState(db, reader, ctx, user.uid);
    if (!state.application) throw new ApplyRefusal(409, NOT_STARTED);
    const applied = [ctx.intakeId, ...state.others.keys()];
    if (!(await anyTakesApplications(db, reader, ctx, applied, now))) throw new ApplyRefusal(403, ORDER_CLOSED);
    const given = chosen.filter((id): id is string => typeof id === "string");
    const exact =
      given.length === chosen.length &&
      given.length === applied.length &&
      new Set(given).size === given.length &&
      given.every((id) => applied.includes(id));
    if (!exact) throw new ApplyRefusal(400, NOT_YOUR_ORDER);
    const places: Record<string, number> = {};
    given.forEach((id, at) => {
      places[id] = at + 1;
    });
    const rankingRef = ownRefs(db, ctx, user.uid).ranking;
    tx.set(rankingRef, { termId, uid: user.uid, order: places, updatedAt: FieldValue.serverTimestamp() });
    return { order: given };
  });
}

// ---------------------------------------------------------------------------
// Sending
// ---------------------------------------------------------------------------

/** What a send did, for the one email that follows it. */
export type Sent = {
  applicationId: string;
  sentAt: Date;
  course: string;
  term: string;
  to: string;
  /** The intake's own wording for the confirmation, as stored. */
  wording: { subject: string; body: string } | null;
  /**
   * The application was sent and is kept back for a check (`KeptBack`). The caller sends NO receipt: the address is
   * unproved. The receipt goes when an admin lets it through.
   */
  keptBack: boolean;
};

/**
 * Whether a send is kept back, and why, from the account as the send's own transaction read it.
 *
 * Only an account still WAITING FOR APPROVAL whose university email is absent or not confirmed. An approved account
 * (member, committee, admin, an approved collaborator) is never kept back.
 *
 * WAITING IS EVERYTHING THAT IS NOT APPROVED, not the one word `pending`: an account record with no role, or with a
 * word this does not know, is judged as a waiting one, so a record that cannot be read never sends straight into review.
 */
const APPROVED_ROLES: readonly string[] = ["member", "committee", "admin"];

export function keptBackFor(account: Pick<Account, "role" | "about">): "none" | "unconfirmed" | null {
  if (APPROVED_ROLES.includes(account.role)) return null;
  if (!account.about.universityEmail.trim()) return "none";
  return account.about.universityEmailVerified ? null : "unconfirmed";
}

export const SOME_NEED_ATTENTION = "Some answers still need attention before you send.";

/**
 * Send the caller's application. The one writer of `stage: "sent"`.
 *
 * It takes NOTHING from the request. It reads the application, the saved
 * answers, the week, the campuses and the order the caller holds NOW, holds them to the
 * stored questions with the same checks the screen runs (`./progress.ts`),
 * and writes, in the same transaction: the stage, when it was sent and
 * whether that was after the apply-by instant, and a snapshot of what the
 * shared sections said at this moment. It also stamps the two locks the form
 * builder reads (the intake's `questionsLockedAt` and the term's
 * `sharedLockedAt`) when they are not stamped yet. A lock's document or field
 * that is missing or unreadable refuses the send: a send never creates a
 * document, and never writes a lock it could not read.
 *
 * AN ACCOUNT STILL WAITING FOR APPROVAL whose university email is absent or not
 * confirmed (`keptBackFor`, read from the account in this transaction) is NOT
 * refused. Its send goes through and is locked like any other, with `keptBack`
 * written on it, and then: neither lock is stamped (a throwaway account must not
 * freeze a form), the route sends no receipt (the address is unproved), and
 * nobody on the committee reads it until an admin lets it through, which stamps
 * the locks and sends the receipt (`../review/letThrough.ts`). Only an account
 * that has not finished joining is refused.
 */
export async function sendIntakeApplication(
  db: Firestore,
  user: Applicant,
  termId: string,
  intakeId: string,
  now: Date,
): Promise<Sent> {
  return db.runTransaction(async (tx: Transaction) => {
    const reader = readerOf(db, tx);
    const ctx = await openContext(db, reader, termId, intakeId, now, { needsTaking: true, uid: user.uid });
    const settingsRef = db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId));
    const [state, settingsSnap, account] = await Promise.all([
      readOwnState(db, reader, ctx, user.uid),
      reader.doc(settingsRef),
      readAccount(reader, db, user.uid),
    ]);
    const application = state.application;
    if (!application) throw new ApplyRefusal(409, NOT_STARTED);
    if (application.wasSent) throw new ApplyRefusal(409, ALREADY_SENT);

    const intakeLock = settingsSnap.exists ? lockStateOf(settingsSnap.data(), "questionsLockedAt") : "unreadable";
    if (intakeLock === "unreadable") throw new ApplyRefusal(409, SETTINGS_UNREADABLE);
    const termLock = lockStateOf(ctx.stored, "sharedLockedAt");
    if (termLock === "unreadable") throw new ApplyRefusal(409, TERM_UNREADABLE);

    // Somebody who has not finished joining cannot send. A waiting account whose university email is absent or
    // not confirmed CAN: it is sent and locked like any other, and kept back from review (`keptBackFor`).
    if (!account.joined) throw new ApplyRefusal(409, JOIN_FIRST);
    const keptBack = keptBackFor(account);

    const progress = progressOf(ctx, state);
    if (progress.blockers.length > 0) {
      const rank = progress.blockers.find((blocker) => blocker.setId === null && blocker.questionId === null);
      throw new ApplyRefusal(400, rank ? rank.message : SOME_NEED_ATTENTION, { issues: progress.blockers });
    }

    const sections = applySections(ctx.sets, ctx.intakeId);
    // What is sent is rebuilt from the questions as they are stored NOW: an answer to a question that is
    // no longer asked is dropped (kept neither in the application nor in the snapshot), and every answer
    // kept is cleaned against its question as stored (type, options, length), so one that no longer fits
    // refuses the send, with the question it is for.
    const noLongerFits: Problem[] = [];
    const answers: Record<string, AnswerValue> = {};
    for (const set of sections.shared) {
      for (const question of askedQuestions(set)) {
        const kept = own(state.saved.answers, question.id);
        if (!kept) continue;
        const cleaned = cleanAnswer(question, kept.value);
        if (!cleaned.ok) noLongerFits.push({ setId: set.id, questionId: question.id, message: `${NO_LONGER_FITS} ${cleaned.error}` });
        else if (cleaned.value !== null) answers[question.id] = cleaned.value;
      }
    }
    const ownAnswers: Record<string, Record<string, AnswerValue>> = {};
    for (const set of [...sections.own, ...(sections.timeSet ? [sections.timeSet] : [])]) {
      const held = own(application.answers, set.id) ?? {};
      const kept: Record<string, AnswerValue> = {};
      for (const question of askedQuestions(set)) {
        const value = own(held, question.id);
        if (value === undefined) continue;
        const cleaned = cleanAnswer(question, value);
        if (!cleaned.ok) noLongerFits.push({ setId: set.id, questionId: question.id, message: `${NO_LONGER_FITS} ${cleaned.error}` });
        else if (cleaned.value !== null) kept[question.id] = cleaned.value;
      }
      if (Object.keys(kept).length > 0) ownAnswers[set.id] = kept;
    }
    if (noLongerFits.length > 0) throw new ApplyRefusal(400, SOME_NEED_ATTENTION, { issues: noLongerFits });
    const availability: AvailabilityMask | null = state.week.some((day) => /[1-9a-f]/i.test(day))
      ? { ...AVAILABILITY_GRID, days: state.week }
      : null;
    // The main campus goes with the week, as it was at this moment: the send is refused above until it is said.
    const snapshot: SharedSnapshot = {
      aboutYou: account.about,
      answers,
      availability,
      mainCampus: state.mainCampus,
      // Where else they could get to, as it stood: a list not said yet goes as not said. The send waits for neither.
      weekdayCampuses: state.weekdayCampuses,
      weekendCampuses: state.weekendCampuses,
      takenAt: now,
    };

    const applyBy = ctx.entry.applyBy;
    const refs = ownRefs(db, ctx, user.uid);
    tx.update(refs.application, {
      stage: "sent",
      sentAt: FieldValue.serverTimestamp(),
      afterDeadline: applyBy !== null && now.getTime() > applyBy.getTime(),
      answers: ownAnswers,
      sharedSnapshot: snapshot,
      ...(keptBack ? { keptBack: { reason: "unconfirmed-email", email: keptBack, at: now } } : {}),
      updatedAt: FieldValue.serverTimestamp(),
    });
    // A send that is kept back stamps NEITHER lock: somebody with a throwaway account must not be able to freeze a
    // form. Letting it through stamps them (`letThrough.ts`).
    if (intakeLock === "open" && !keptBack) {
      tx.update(settingsRef, { questionsLockedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    }
    if (termLock === "open" && !keptBack) {
      tx.update(formRef(db, termId), { sharedLockedAt: FieldValue.serverTimestamp() });
    }
    const settings = normaliseIntakeSettings(settingsSnap.id, settingsSnap.data());
    const wording = settings.outcomeWording.confirmation ?? null;
    return {
      applicationId: application.id,
      sentAt: now,
      course: ctx.entry.name,
      term: ctx.term.round.label,
      to: (user.email ?? "").trim(),
      wording: wording ? { subject: wording.subject, body: wording.body } : null,
      keptBack: keptBack !== null,
    };
  });
}
