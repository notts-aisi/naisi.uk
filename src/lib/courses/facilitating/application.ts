import type { FormQuestion } from "@/lib/applications/intakes/formModel";
import { normaliseFormQuestion } from "@/lib/applications/intakes/formNormalise";
import { isId } from "@/lib/applications/keys";
import { FACILITATING_COLLECTION } from "../facilitatorAsks/model";
import { isValidDateKey } from "../weekPlan";
import { CO_FACILITATOR_ANSWERS, type CoFacilitatorAnswer } from "./coFacilitatorWords";

/**
 * AN APPLICATION TO FACILITATE A COURSE RUN: one person asking to facilitate
 * the run an intake names, by answering that intake's form for facilitators
 * (`./form.ts`). Separate from any application to TAKE the course: a person
 * may hold both.
 *
 * ## Where it is kept
 *
 * In `courseFacilitating` (the facilitators' collection, closed to every
 * browser by `firestore.rules`, written and read only by routes), at
 * `{runId}__facapply__{uid}`: one a person a run. The id is CONSTRUCT-ONLY
 * ({@link facilitatorApplicationId}): run ids already contain `__`, so it is
 * never parsed, and every part of it is also a field.
 *
 *   `{ kind: "application", runId, termId, intakeId, uid, startedAt,
 *      answers: { [questionId]: string | string[] },
 *      questions: FormQuestion[], sentAt,
 *      decision: null, byUid: "", decidedAt: null, toldAt: null, message: "" }`
 *
 *  - `startedAt`: the first save. The person's week counts for the
 *    application only when they confirmed it after this.
 *  - `answers`: theirs, saved as they type, until it is sent.
 *  - `questions`: the questions AS THEY READ WHEN IT WAS SENT ([] until then),
 *    so what they answered is read beside what was asked.
 *  - `sentAt`: null until Send. After it nothing of theirs changes.
 *  - `decision`, `byUid`, `decidedAt`, `toldAt`, `message`: the decision on
 *    it, who made it, when, when they were told, and the words told them.
 *    Written empty when the record is made, and by the decision's own
 *    writer after that, never by the person's routes.
 *  - `answerBy`, `answer`, `answeredAt`: an OFFER to co-facilitate
 *    (`decision: "co-facilitator"`) is one the person answers. `answerBy` is
 *    the London civil date the offer's email asks them to answer by, written
 *    with the decision; `answer` ("yes" or "participant") and `answeredAt`
 *    are written once, by the person's own answer
 *    (`./coFacilitatorAnswer.ts`), and never changed after. Absent on every
 *    other decision. Nothing lapses: an answer after the day is taken.
 *  - `offeredAsSecondPlace`: written with the offer, `true` only when the
 *    offer's own transaction found that the place its answer gives would be
 *    a second place in the term, which only an admin may offer (anybody else
 *    is refused there), and `false` otherwise. The answer reads it: a place
 *    that has become a second place since the offer was made is refused, so
 *    no second place in a term is ever given that no admin gave. Nothing
 *    else reads it, and it is never shown.
 *  - `sending`: `{ byUid, since }` while the decision's email is being sent
 *    (who is sending it and since when), else null or absent. The claim
 *    that makes that one email go once: taken in the decision's own
 *    transaction, and by "Send the email again" in one of its own; cleared
 *    when the email went or did not; one older than
 *    {@link SENDING_CLAIM_MS} was left by a send that never finished, and
 *    may be taken again. Written only by the decision's writer.
 *  - `emailThrewAt`: when a send of the decision's email threw, its error not
 *    showing the message was never handed over, so nobody can say whether it
 *    reached the person; null or absent otherwise. Only when, nothing else. Written
 *    by the decision's writer as that send settles, and cleared by a send of
 *    it that went; while it stands every reader is told nobody can say
 *    whether the email went, never that it did not go.
 *
 * It goes with the account (`uid`) and with the run (`runId`), by the steps
 * that already delete every document of the collection naming them; an
 * account deleted that decided one is cleared from `byUid` by the same step.
 *
 * A DAMAGED RECORD IS NONE: a document whose `kind`, `runId` or `uid` cannot be
 * read is not an application ({@link normaliseFacilitatorApplication} answers
 * null).
 *
 * Pure: no reads, no writes, nothing server-only, so a client component may
 * import the types. The one writer is `./applicationStore.ts`.
 */

export { FACILITATING_COLLECTION };

export const FACILITATOR_APPLICATION_KIND = "application";

/** The three decisions an application to facilitate can have. */
export type FacilitatorDecision = "facilitator" | "co-facilitator" | "no";
export const FACILITATOR_DECISIONS: readonly FacilitatorDecision[] = ["facilitator", "co-facilitator", "no"];

/** One answer: writing, a link or one choice as text; several choices as a list. */
export type FacilitatorAnswer = string | string[];

export type FacilitatorApplication = {
  kind: typeof FACILITATOR_APPLICATION_KIND;
  runId: string;
  /** The term and intake whose form it answers. */
  termId: string;
  intakeId: string;
  uid: string;
  startedAt: Date | null;
  answers: Record<string, FacilitatorAnswer>;
  /** The questions as they read when it was sent; empty until then. */
  questions: FormQuestion[];
  sentAt: Date | null;
  decision: FacilitatorDecision | null;
  /** Who decided, or "" (none yet, or an account since deleted). */
  byUid: string;
  decidedAt: Date | null;
  toldAt: Date | null;
  message: string;
  /** The decision's email being sent: who is sending it and since when, or null. */
  sending: { byUid: string; since: Date } | null;
  /** When a send of the decision's email threw, so nobody can say whether it went; null otherwise. */
  emailThrewAt: Date | null;
  /** An offer to co-facilitate: the day (a London civil date) its email asks them to answer by, or null. */
  answerBy: string | null;
  /** Their answer to that offer, once given, or null. */
  answer: CoFacilitatorAnswer | null;
  answeredAt: Date | null;
  /** That offer was an admin's, made as a second place in the term: strictly `true` as stored, else false. */
  offeredAsSecondPlace: boolean;
};

/** How long a claim on a decision's email is a send still at work: one older was left by a send that never finished. */
export const SENDING_CLAIM_MS = 10 * 60 * 1000;

/** Whether a claim on a decision's email stands at `now`: there, and no older than {@link SENDING_CLAIM_MS}. */
export function sendingStands(sending: FacilitatorApplication["sending"], now: Date): boolean {
  return sending !== null && now.getTime() - sending.since.getTime() <= SENDING_CLAIM_MS;
}

/**
 * What became of a decided application's email, read at `now`: it went, it is being sent, nobody can say whether it
 * went (a send of it threw), or it has not gone.
 */
export type DecisionEmailState = "went" | "sending" | "unknown" | "not-gone";

/** The email's state, from the record alone; null while it is undecided. */
export function decisionEmailState(
  application: Pick<FacilitatorApplication, "decision" | "toldAt" | "sending" | "emailThrewAt">,
  now: Date,
): DecisionEmailState | null {
  if (application.decision === null) return null;
  if (application.toldAt !== null) return "went";
  if (sendingStands(application.sending, now)) return "sending";
  return application.emailThrewAt !== null ? "unknown" : "not-gone";
}

/** The application's document id. CONSTRUCT-ONLY, NEVER PARSE: run ids already contain `__`. */
export function facilitatorApplicationId(runId: string, uid: string): string {
  return `${runId}__facapply__${uid}`;
}

/** `/applications/<term>/<course>/facilitate`: the page a person applies to facilitate on, built from ids. */
export function facilitatePath(termId: string, intakeId: string): string {
  return `/applications/${encodeURIComponent(termId)}/${encodeURIComponent(intakeId)}/facilitate`;
}

/** The intake's staff address: `/admin/admissions/forms/<term>/programmes/<course>`, built from ids. */
const intakeStaffPath = (termId: string, intakeId: string) =>
  `/admin/admissions/forms/${encodeURIComponent(termId)}/programmes/${encodeURIComponent(intakeId)}`;

/** The page staff read one person's application to facilitate on, built from ids. */
export function facilitatorApplicationPath(termId: string, intakeId: string, uid: string): string {
  return `${intakeStaffPath(termId, intakeId)}/people/facilitate/${encodeURIComponent(uid)}`;
}

/** The Groups tab's Facilitators view, where the list of applications to facilitate is drawn. */
export function facilitatorsViewPath(termId: string, intakeId: string): string {
  return `${intakeStaffPath(termId, intakeId)}/groups/facilitators`;
}

/** The intake's Review tab: a reviewer's own page, and their way back from an application to facilitate. */
export function reviewTabPath(termId: string, intakeId: string): string {
  return `${intakeStaffPath(termId, intakeId)}/review`;
}

function asDate(value: unknown): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const holder = value as { toDate?: () => Date } | null;
  if (holder && typeof holder.toDate === "function") {
    const date = holder.toDate();
    return date instanceof Date && !Number.isNaN(date.getTime()) ? date : null;
  }
  return null;
}

const text = (value: unknown): string => (typeof value === "string" ? value : "");

/** A claim on the decision's email as stored: who and since when, both there, or none. */
function sendingOf(raw: unknown): FacilitatorApplication["sending"] {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const claim = raw as Record<string, unknown>;
  const byUid = text(claim.byUid);
  const since = asDate(claim.since);
  return byUid && since ? { byUid, since } : null;
}

/** The stored answers: a key that is not an id, or a value that is not text or a list of text, is dropped. */
export function answersOf(raw: unknown): Record<string, FacilitatorAnswer> {
  const out: Record<string, FacilitatorAnswer> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!isId(key)) continue;
    if (typeof value === "string") out[key] = value;
    else if (Array.isArray(value) && value.every((item) => typeof item === "string")) out[key] = [...(value as string[])];
  }
  return out;
}

/**
 * A stored application to facilitate, read safely, or null when the document
 * is not one: a `kind` other than "application", or no run or person. A field
 * that is missing or of the wrong type reads as its empty value; a decision
 * that is not one of the three reads as none.
 */
export function normaliseFacilitatorApplication(raw: unknown): FacilitatorApplication | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const data = raw as Record<string, unknown>;
  if (data.kind !== FACILITATOR_APPLICATION_KIND) return null;
  const runId = text(data.runId);
  const uid = text(data.uid);
  if (!runId || !uid) return null;
  const questions: FormQuestion[] = [];
  if (Array.isArray(data.questions)) {
    for (const entry of data.questions) {
      const question = normaliseFormQuestion(entry);
      if (question && !questions.some((each) => each.id === question.id)) questions.push(question);
    }
  }
  return {
    kind: FACILITATOR_APPLICATION_KIND,
    runId,
    termId: text(data.termId),
    intakeId: text(data.intakeId),
    uid,
    startedAt: asDate(data.startedAt),
    answers: answersOf(data.answers),
    questions,
    sentAt: asDate(data.sentAt),
    decision: FACILITATOR_DECISIONS.find((each) => each === data.decision) ?? null,
    byUid: text(data.byUid),
    decidedAt: asDate(data.decidedAt),
    toldAt: asDate(data.toldAt),
    message: text(data.message),
    sending: sendingOf(data.sending),
    emailThrewAt: asDate(data.emailThrewAt),
    answerBy: typeof data.answerBy === "string" && isValidDateKey(data.answerBy) ? data.answerBy : null,
    answer: CO_FACILITATOR_ANSWERS.find((each) => each === data.answer) ?? null,
    answeredAt: asDate(data.answeredAt),
    offeredAsSecondPlace: data.offeredAsSecondPlace === true,
  };
}

/** A stored application about this run and this person, or null: a record whose own fields name another is none. */
export function facilitatorApplicationFor(raw: unknown, runId: string, uid: string): FacilitatorApplication | null {
  const application = normaliseFacilitatorApplication(raw);
  return application && application.runId === runId && application.uid === uid ? application : null;
}

/** An offer to co-facilitate that the person has not answered yet. */
export const offerOpen = (application: Pick<FacilitatorApplication, "decision" | "answer"> | null): boolean =>
  application !== null && application.decision === "co-facilitator" && application.answer === null;

/** Whether it has been sent. */
export const facilitatorApplicationSent = (application: Pick<FacilitatorApplication, "sentAt"> | null): boolean =>
  application !== null && application.sentAt !== null;
