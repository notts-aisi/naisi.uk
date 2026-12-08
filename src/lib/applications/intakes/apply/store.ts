import "server-only";
import { FieldValue, type Firestore, type Transaction } from "firebase-admin/firestore";
import type { AvailabilityMask } from "@/lib/admissions/availability";
import { AvailabilityError, saveUsualWeek } from "../../availability/store";
import { AVAILABILITY_GRID, normaliseAvailability } from "../../availability/model";
import { AVAILABILITY_COLLECTION, availabilityId } from "../collections";
import { aboutYouFromAccount } from "../../applicant/account";
import { sendHoldFor } from "../../applicant/join";
import { isId } from "../../keys";
import type { AboutYou } from "../../model";
import {
  INTAKE_APPLICATIONS_COLLECTION,
  INTAKE_SETTINGS_COLLECTION,
  SAVED_ANSWERS_COLLECTION,
  TERM_RANKINGS_COLLECTION,
  intakeApplicationId,
  intakeSettingsId,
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
  NOT_STARTED,
  NOT_YOUR_ORDER,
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
import { applySections, computeProgress, askedQuestions, type Progress } from "./progress";
import { intakeTaking } from "./window";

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

export type Account = { about: AboutYou; joined: boolean; displayName: string };

export async function readAccount(reader: Reader, db: Firestore, uid: string): Promise<Account> {
  const snap = await reader.doc(db.collection("users").doc(uid));
  const data = snap.exists ? snap.data() : null;
  const displayName = typeof data?.displayName === "string" ? data.displayName.trim() : "";
  return { about: aboutYouFromAccount(data), joined: snap.exists, displayName };
}

// ---------------------------------------------------------------------------
// What a person holds
// ---------------------------------------------------------------------------

/** Everything of the person's own the screens and the send read, from one set of reads. */
export type OwnState = {
  application: IntakeApplicationDoc | null;
  saved: SavedAnswersDoc;
  week: string[];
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
  const others = new Map<string, IntakeApplicationDoc>();
  refs.others.forEach((other, at) => {
    const snap = otherSnaps[at];
    if (!snap?.exists) return;
    const read = normaliseIntakeApplication(snap.id, snap.data());
    if (read) others.set(other.intakeId, read);
  });
  return {
    application: appSnap.exists ? normaliseIntakeApplication(appSnap.id, appSnap.data()) : null,
    saved: normaliseSavedAnswers(uid, savedSnap.exists ? savedSnap.data() : null),
    week: [...normaliseAvailability(weekSnap.exists ? weekSnap.data() : null).usualWeek.days],
    ranking: rankSnap.exists ? normaliseTermRanking(rankSnap.id, rankSnap.data()) : null,
    others,
  };
}

/** Whether this person's applications in the term are more than one, counting this one. */
export const needsRanking = (state: Pick<OwnState, "others">): boolean => state.others.size >= 1;

/** Whether the ranking puts every one of these intakes in a place. */
export function rankingCovers(ranking: TermRankingDoc | null, intakeIds: readonly string[]): boolean {
  if (!ranking) return false;
  return intakeIds.every((id) => Object.hasOwn(ranking.order, id));
}

/** The intakes the person has an application to, this one included, in the order they chose, then the term's. */
export function rankedIntakes(ctx: Pick<ApplyContext, "intakeId" | "term">, state: Pick<OwnState, "others" | "ranking">): string[] {
  const applied = ctx.term.programmeIds.filter((id) => id === ctx.intakeId || state.others.has(id));
  const placeOf = (id: string) => (state.ranking && Object.hasOwn(state.ranking.order, id) ? state.ranking.order[id] : Number.POSITIVE_INFINITY);
  return [...applied].sort((a, b) => placeOf(a) - placeOf(b) || applied.indexOf(a) - applied.indexOf(b));
}

/** The progress of this person's application, from what they hold. */
export function progressOf(ctx: ApplyContext, state: OwnState): Progress {
  const applied = [ctx.intakeId, ...state.others.keys()];
  return computeProgress({
    sections: applySections(ctx.sets, ctx.intakeId),
    answers: state.application?.answers ?? {},
    saved: state.saved.answers,
    week: state.week,
    needsRanking: needsRanking(state),
    ranked: rankingCovers(state.ranking, applied),
  });
}

// ---------------------------------------------------------------------------
// The first checks every writer makes
// ---------------------------------------------------------------------------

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
  { needsTaking }: { needsTaking: boolean },
): Promise<ApplyContext> {
  const loaded = await loadApplyContext(db, reader, termId, intakeId, now);
  if (!loaded.ok) throw new ApplyRefusal(loaded.status, loaded.error);
  const { context } = loaded;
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
  | { kind: "week"; days: unknown };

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
 * Save one thing of the caller's application: start it, answer a section, or
 * paint their usual week. The first of any of them CREATES the application,
 * and only while the intake is taking applications; once it has been sent,
 * none of them changes anything.
 */
export async function saveApplication(
  db: Firestore,
  user: Applicant,
  termId: string,
  intakeId: string,
  body: SaveBody,
  now: Date,
): Promise<Saved> {
  return db.runTransaction(async (tx: Transaction) => {
    const reader = readerOf(db, tx);
    const ctx = await openContext(db, reader, termId, intakeId, now, { needsTaking: true });
    const refs = ownRefs(db, ctx, user.uid);
    const [appSnap, savedSnap, accountRead] = await Promise.all([
      reader.doc(refs.application),
      body.kind === "answers" ? reader.doc(refs.saved) : Promise.resolve(null),
      readAccount(reader, db, user.uid),
    ]);
    const existing = appSnap.exists ? normaliseIntakeApplication(appSnap.id, appSnap.data()) : null;
    if (appSnap.exists && (!existing || existing.wasSent)) throw new ApplyRefusal(409, ALREADY_SENT);

    let toSaved: Record<string, { value: AnswerValue; updatedAt: Date }> | null = null;
    let toApplication: { setId: string; answers: Record<string, AnswerValue> } | null = null;

    if (body.kind === "answers") {
      const set = setOf(ctx, body.setId);
      if (!set) throw new ApplyRefusal(404, NO_SUCH_SECTION);
      const given = new Map<string, AnswerValue | null>();
      for (const question of askedQuestions(set)) {
        if (!Object.hasOwn(body.answers, question.id)) continue;
        const cleaned = cleanAnswer(question, body.answers[question.id]);
        if (!cleaned.ok) throw new ApplyRefusal(400, cleaned.error, { questionId: question.id });
        given.set(question.id, cleaned.value);
      }
      if (set.scope.kind === "shared") {
        const current = normaliseSavedAnswers(user.uid, savedSnap?.exists ? savedSnap.data() : null);
        toSaved = mergedSaved(current.answers, given, now);
      } else {
        const current = existing && Object.hasOwn(existing.answers, set.id) ? existing.answers[set.id] : {};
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

/**
 * Put the caller's applications in the order they would rather do them in.
 * One ranking per person per term, whichever application they are on: it is
 * written here and read by every application of theirs that term. It asks for
 * every course they have applied to, once each, and nothing else.
 *
 * It does NOT need the intake to be taking applications (the order of
 * applications already sent is theirs to change), and it changes no
 * application: each is read, and none is written.
 */
export async function saveRanking(
  db: Firestore,
  user: Applicant,
  termId: string,
  intakeId: string,
  order: readonly unknown[],
  now: Date,
): Promise<{ order: string[] }> {
  return db.runTransaction(async (tx: Transaction) => {
    const reader = readerOf(db, tx);
    const ctx = await openContext(db, reader, termId, intakeId, now, { needsTaking: false });
    const state = await readOwnState(db, reader, ctx, user.uid);
    if (!state.application) throw new ApplyRefusal(409, NOT_STARTED);
    const applied = [ctx.intakeId, ...state.others.keys()];
    const given = order.filter((id): id is string => typeof id === "string");
    const exact =
      given.length === order.length &&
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
};

export const SOME_NEED_ATTENTION = "Some answers still need attention before you send.";

/**
 * Send the caller's application. The one writer of `stage: "sent"`.
 *
 * It takes NOTHING from the request. It reads the application, the saved
 * answers, the week and the order the caller holds NOW, holds them to the
 * stored questions with the same checks the screen runs (`./progress.ts`),
 * and writes, in the same transaction: the stage, when it was sent and
 * whether that was after the apply-by instant, and a snapshot of what the
 * shared sections said at this moment. It also stamps the two locks the form
 * builder reads (the intake's `questionsLockedAt` and the term's
 * `sharedLockedAt`) when they are not stamped yet. A lock's document or field
 * that is missing or unreadable refuses the send: a send never creates a
 * document, and never writes a lock it could not read.
 */
export async function sendApplication(
  db: Firestore,
  user: Applicant,
  termId: string,
  intakeId: string,
  now: Date,
): Promise<Sent> {
  return db.runTransaction(async (tx: Transaction) => {
    const reader = readerOf(db, tx);
    const ctx = await openContext(db, reader, termId, intakeId, now, { needsTaking: true });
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

    const hold = sendHoldFor({ joined: account.joined, role: user.role, about: account.about });
    if (hold) throw new ApplyRefusal(409, hold.message);

    const progress = progressOf(ctx, state);
    if (progress.blockers.length > 0) {
      const rank = progress.blockers.find((blocker) => blocker.setId === null && blocker.questionId === null);
      throw new ApplyRefusal(400, rank ? rank.message : SOME_NEED_ATTENTION, { issues: progress.blockers });
    }

    const sections = applySections(ctx.sets, ctx.intakeId);
    const answers: Record<string, AnswerValue> = {};
    for (const set of sections.shared) {
      for (const question of askedQuestions(set)) {
        const saved = Object.hasOwn(state.saved.answers, question.id) ? state.saved.answers[question.id] : undefined;
        if (saved) answers[question.id] = saved.value;
      }
    }
    const availability: AvailabilityMask | null = state.week.some((day) => /[1-9a-f]/i.test(day))
      ? { ...AVAILABILITY_GRID, days: state.week }
      : null;
    const snapshot: SharedSnapshot = { aboutYou: account.about, answers, availability, takenAt: now };

    const applyBy = ctx.entry.applyBy;
    const refs = ownRefs(db, ctx, user.uid);
    tx.update(refs.application, {
      stage: "sent",
      sentAt: FieldValue.serverTimestamp(),
      afterDeadline: applyBy !== null && now.getTime() > applyBy.getTime(),
      sharedSnapshot: snapshot,
      updatedAt: FieldValue.serverTimestamp(),
    });
    if (intakeLock === "open") {
      tx.update(settingsRef, { questionsLockedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    }
    if (termLock === "open") {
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
    };
  });
}
