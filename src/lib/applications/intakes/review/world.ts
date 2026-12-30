import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { isId, own } from "../../keys";
import { isApplicationForm, isPerCourseTerm } from "../../normalise";
import { formRef } from "../../repo";
import {
  canReadIntakeApplication,
  canReadOtherReviews,
  canSeeApplicantEmail,
  roleOnIntake,
  type IntakeRole,
  type ApplicationAccess,
  type IntakeAccess,
  type IntakeReviewAccess,
} from "../access";
import { loadApplyContext, readerOf, type ApplyContext } from "../apply/context";
import type { AnswerValue, IntakeApplicationDoc } from "../apply/model";
import { normaliseIntakeApplication, normaliseSavedAnswers, normaliseTermRanking } from "../apply/normalise";
import {
  INTAKE_APPLICATIONS_COLLECTION,
  INTAKE_SETTINGS_COLLECTION,
  SAVED_ANSWERS_COLLECTION,
  TERM_RANKINGS_COLLECTION,
  intakeSettingsId,
  isIdPart,
  savedAnswersId,
} from "../collections";
import type { IntakeSettingsDoc } from "../model";
import { normaliseIntakeSettings, normalisePerCourseTerm } from "../normalise";
import { INTAKE_DECISIONS_COLLECTION, INTAKE_REVIEWS_COLLECTION } from "../staffCollections";
import { normaliseIntakeDecision, type IntakeDecisionDoc } from "./decision";
import { openOutcome, pendingOutcome, reviewsLocked } from "../decide/state";
import type { IntakeReviewDoc } from "./model";
import { normaliseIntakeReview } from "./normalise";
import type { Context, Facts, Gate } from "./project";

/**
 * EVERYTHING A STAFF SCREEN OF ONE INTAKE'S APPLICATIONS IS DRAWN FROM, read
 * once: the term and the intake (through the apply package's own context
 * reader), its settings, every application, review and decision it holds and
 * each person's place for the term.
 *
 * STAFF ONLY, and one of the two files that name the reviews and decisions
 * (the other is `./store.ts`). Nothing here asks who is calling: the caller
 * builds a {@link Gate} from the shared predicates and hands it to
 * `./project.ts`. Every read is one or two equalities on fields every writer
 * stores (`termId`, `intakeId`), so none needs a declared index.
 */

export type World = {
  termId: string;
  intakeId: string;
  context: ApplyContext;
  access: IntakeAccess;
  /** Null when the settings document is not there: reviewers then read nothing. */
  settings: IntakeSettingsDoc | null;
  applications: IntakeApplicationDoc[];
  reviews: IntakeReviewDoc[];
  decisions: Map<string, IntakeDecisionDoc>;
  /** Each applicant's place for this intake, by uid. */
  places: Map<string, number>;
  /** What each person with a STARTED application has saved for the shared questions, by uid: for a section count alone. */
  savedShared: Map<string, Record<string, AnswerValue>>;
};

/** An intake's access, from its entry: `coLeadUids` is required, so a caller handing a shape without it fails the typecheck rather than refusing every co-lead. */
export function accessOfIntake(termId: string, intakeId: string, entry: { leadUid: string | null; coLeadUids: readonly string[]; reviewerUids: readonly string[] }): IntakeAccess {
  return { termId, intakeId, leadUid: entry.leadUid, coLeadUids: [...entry.coLeadUids], reviewerUids: [...entry.reviewerUids] };
}

/**
 * THE CALLER'S ROLE ON AN INTAKE, from the term alone: ONE read, before any application, review, decision, ranking
 * or saved answer is read. Null for no term, no intake and a caller with no role on it, all the one answer, so a
 * stranger makes the server read one document and learns nothing. Every staff read asks this first, then loads the
 * rest ({@link loadWorld}).
 */
export async function readRoleOnIntake(
  db: Firestore,
  user: SessionUser,
  termId: string,
  intakeId: string,
): Promise<{ access: IntakeAccess; role: IntakeRole } | null> {
  if (!isId(termId) || !isIdPart(intakeId)) return null;
  const snap = await formRef(db, termId).get();
  if (!snap.exists) return null;
  const stored = snap.data();
  if (isApplicationForm(stored) || !isPerCourseTerm(stored)) return null;
  const entry = own(normalisePerCourseTerm(snap.id, stored).programmes, intakeId);
  if (!entry) return null;
  const access = accessOfIntake(termId, intakeId, entry);
  const role = roleOnIntake(user, access);
  return role ? { access, role } : null;
}

/**
 * Whether the intake is one people join by invitation, read from the term
 * alone: such a course takes no applications, so its Review, Ready to send
 * and Application form are not its pages, and each answers as a page that is
 * not for the course does. False for anything that is not such an intake
 * (the pages' own readers answer the rest as before).
 */
export async function joinsByInvitation(db: Firestore, termId: string, intakeId: string): Promise<boolean> {
  if (!isId(termId) || !isIdPart(intakeId)) return false;
  const snap = await formRef(db, termId).get();
  if (!snap.exists) return false;
  const stored = snap.data();
  if (isApplicationForm(stored) || !isPerCourseTerm(stored)) return false;
  return own(normalisePerCourseTerm(snap.id, stored).programmes, intakeId)?.joinMode === "invitation";
}

export async function loadWorld(db: Firestore, termId: string, intakeId: string, now: Date = new Date()): Promise<World | null> {
  const loaded = await loadApplyContext(db, readerOf(db), termId, intakeId, now);
  if (!loaded.ok) return null;
  const { context } = loaded;
  const [settingsSnap, apps, reviews, decisions, rankings] = await Promise.all([
    db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId)).get(),
    db.collection(INTAKE_APPLICATIONS_COLLECTION).where("termId", "==", termId).where("intakeId", "==", intakeId).get(),
    db.collection(INTAKE_REVIEWS_COLLECTION).where("termId", "==", termId).where("intakeId", "==", intakeId).get(),
    db.collection(INTAKE_DECISIONS_COLLECTION).where("termId", "==", termId).where("intakeId", "==", intakeId).get(),
    db.collection(TERM_RANKINGS_COLLECTION).where("termId", "==", termId).get(),
  ]);
  const applications: IntakeApplicationDoc[] = [];
  for (const doc of apps.docs) {
    const read = normaliseIntakeApplication(doc.id, doc.data());
    // Read by the ids the document is KEYED by, never by fields it stores.
    if (read && read.termId === termId && read.intakeId === intakeId) applications.push(read);
  }
  const reviewDocs: IntakeReviewDoc[] = [];
  for (const doc of reviews.docs) {
    const read = normaliseIntakeReview(doc.id, doc.data());
    if (read && read.termId === termId && read.intakeId === intakeId) reviewDocs.push(read);
  }
  const decisionMap = new Map<string, IntakeDecisionDoc>();
  for (const doc of decisions.docs) {
    const read = normaliseIntakeDecision(doc.id, doc.data());
    if (read && read.termId === termId && read.intakeId === intakeId) decisionMap.set(read.uid, read);
  }
  const places = new Map<string, number>();
  for (const doc of rankings.docs) {
    const read = normaliseTermRanking(doc.id, doc.data());
    const place = read ? own(read.places, intakeId) : undefined;
    if (read && place !== undefined) places.set(read.uid, place);
  }
  // A started application's saved shared answers, read for the section count only. A place given by hand is no
  // application, so it has none to count.
  const savedShared = new Map<string, Record<string, AnswerValue>>();
  const started = applications.filter((application) => application.stage !== "sent" && application.via !== "hand");
  if (started.length > 0) {
    const docs = await db.getAll(...started.map((application) => db.collection(SAVED_ANSWERS_COLLECTION).doc(savedAnswersId(application.uid))));
    docs.forEach((doc, at) => {
      if (!doc.exists) return;
      const read = normaliseSavedAnswers(started[at].uid, doc.data());
      savedShared.set(started[at].uid, Object.fromEntries(Object.entries(read.answers).map(([id, entry]) => [id, entry.value])));
    });
  }
  return {
    termId,
    intakeId,
    context,
    access: accessOfIntake(termId, intakeId, context.entry),
    settings: settingsSnap.exists ? normaliseIntakeSettings(settingsSnap.id, settingsSnap.data()) : null,
    applications,
    reviews: reviewDocs,
    decisions: decisionMap,
    places,
    savedShared,
  };
}

/** The shared predicates, asked of each application for this caller. */
export function gateFor(user: SessionUser, world: Pick<World, "access" | "settings" | "termId" | "intakeId">): Gate {
  const review: IntakeReviewAccess | null = world.settings;
  const key = (uid: string): ApplicationAccess => ({ termId: world.termId, intakeId: world.intakeId, uid });
  return {
    read: (uid) => canReadIntakeApplication(user, world.access, review, key(uid)),
    email: (uid) => canSeeApplicantEmail(user, world.access, key(uid)),
    others: (uid) => canReadOtherReviews(user, world.access, key(uid)),
  };
}

/**
 * Every application of the intake as Review reads it. A place given by hand (`via: "hand"`) is no application: never
 * sent, never read, so it is in no list or count of Review's (the places count reads `world.applications` itself).
 */
export function factsOf(world: World): Facts[] {
  return world.applications.filter((application) => application.via !== "hand").map((application) => {
    const decision = world.decisions.get(application.uid) ?? null;
    return {
      application,
      reviews: world.reviews.filter((review) => review.applicantUid === application.uid),
      decision: decision
        ? {
            outcome: decision.outcome,
            hold: decision.hold,
            wasSent: decision.wasSent,
            unreadable: decision.unreadable,
            pendingSend: decision.wasSent && pendingOutcome(decision) !== null,
            reviewsLocked: reviewsLocked(decision),
            openOutcome: openOutcome(decision),
            suggestedIntake: decision.suggestedIntake,
            interview: { metAt: decision.interview.metAt },
          }
        : null,
      place: world.places.get(application.uid) ?? null,
      savedShared: world.savedShared.get(application.uid) ?? null,
    };
  });
}

export function contextOfWorld(world: World, names: ReadonlyMap<string, string>): Context {
  return {
    sets: world.context.sets,
    intakeId: world.intakeId,
    reviewsNeeded: world.settings?.reviewsNeeded ?? 1,
    batches: world.settings?.batches ?? [],
    names,
    courseName: world.context.entry.name,
    termLabel: world.context.term.round.label,
  };
}
