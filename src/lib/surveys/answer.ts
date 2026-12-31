import "server-only";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import {
  SURVEY_ANSWERS_COLLECTION,
  SURVEY_PEOPLE_COLLECTION,
  SURVEYS_COLLECTION,
  asksQuotes,
  normalizeSurvey,
  normalizeSurveyPerson,
  programmeOf,
  type SurveyAnswerVia,
  type SurveyDoc,
  type SurveyPersonDoc,
} from "@/lib/firestore/surveys";
import { writeKairosChoice } from "@/lib/kairos/choice";
import { KAIROS_REFUSAL } from "@/lib/kairos/words";
import { consentsAskedOf } from "./consent";
import { asksKairosHere } from "./courseTerm";
import { blankRefusal } from "./blank";
import { readSurveyAnswers, readSurveyConsents, withoutLines, type SurveyConsentPurpose } from "./items";
import { groupHasMet, hiddenLinesFor, toldGroupOf } from "./personFacts";
import { isOpen } from "./repo";
import { REFUSAL } from "./words";

/**
 * "SEND MY ANSWERS": one person's answers, kept once.
 *
 * EVERY REQUIRED QUESTION ANSWERED (`missingRequired`): a send with one left
 * blank is refused whole, naming them, before anything is written. A consent
 * box, the Kairos box and the quote tick are never required.
 *
 * Nothing is kept before this: no draft, no record of the survey being opened,
 * nothing about how long somebody spent. What is kept is the answers, the
 * survey, the person, the day and time they were sent, whether by their
 * personal link or signed in, and whether their group had met for the first
 * time by then.
 *
 * ONE ANSWER PER PERSON, in a transaction on their own row: the row says
 * whether they have answered, and the answer is written beside the stamp, so
 * two presses at once keep one and refuse the other. The survey is read again
 * inside it, so an answer sent as the survey closes is held to the moment it
 * was sent.
 *
 * WHAT A CONSENT BLOCK'S BOXES SAY goes on the person's row, never into the
 * answers: a yes or a no for each box the survey asks them (a box left
 * unticked is a no), with when it was said. The row is where the person can change it
 * later, and where a follow-up survey reads who said yes; an answer can never
 * change once sent.
 *
 * THE KAIROS CHOICE, when the person changed it on the form (`kairos`, true
 * to share and false not to), is kept on their own record through its one
 * writer, in the same transaction: the answers and the choice are kept
 * together, or neither is. The form sends it only when the box was changed,
 * so leaving it as it was writes nothing. A survey whose form draws no box
 * (`asksKairosHere`: a survey after an event, or a course's own survey) refuses
 * an answer that sends one, so nothing it is sent can change the choice.
 */

/**
 * A refusal, with the ids of the required questions left blank when that is
 * why (`missing`, in the survey's order), so the form can say so beside each.
 */
export type AnswerOutcome = { ok: true } | { ok: false; status: number; error: string; missing?: string[] };

export async function recordAnswer(
  db: Firestore,
  input: {
    survey: SurveyDoc;
    person: SurveyPersonDoc;
    raw: unknown;
    consents?: unknown;
    kairos?: unknown;
    via: SurveyAnswerVia;
    now: Date;
  },
): Promise<AnswerOutcome> {
  const { survey, person, via, now } = input;
  if (person.answered) return { ok: false, status: 409, error: REFUSAL.answered };
  if (!isOpen(survey, now)) return { ok: false, status: 409, error: REFUSAL.closed };

  // A tick under a long answer is kept with it only where the form drew the
  // box (`asksQuotes`): the survey about leaving draws none.
  const read = readSurveyAnswers(survey.items, input.raw, { quotes: asksQuotes(survey) });
  if (read.problems.length > 0) return { ok: false, status: 400, error: read.problems[0].message };
  const said = readSurveyConsents(survey.items, input.consents);
  if (said.problem) return { ok: false, status: 400, error: said.problem };
  // Only the boxes this person was asked: the survey at the end asks the
  // follow-ups box only of somebody whose before survey has not had their
  // word, and a box they were not shown says nothing for them.
  const asked = await consentsAskedOf(db, survey, person.respondent);
  for (const purpose of Object.keys(said.consents) as SurveyConsentPurpose[]) {
    if (!asked.includes(purpose)) delete said.consents[purpose];
  }
  const consented = Object.keys(said.consents).length > 0;
  // Only the lines this person was shown: the Facilitator line is not shown to
  // somebody who facilitates a group of the run, and a line they were not
  // shown says nothing for them.
  const hidden = await hiddenLinesFor(db, survey, person.respondent.uid);
  const answers = withoutLines(read.answers, hidden);
  // Every required question answered (Zach, 30 Oct 2026), or nothing is kept.
  const blank = blankRefusal(survey.items, answers, hidden);
  if (blank) return blank;
  const kairos = input.kairos;
  if (kairos !== undefined && typeof kairos !== "boolean") return { ok: false, status: 400, error: REFUSAL.body };
  // Only where the form drew the box: never on a course's own survey, whose
  // answers never set or change the person's Kairos choice, whatever is sent.
  if (kairos !== undefined && !(await asksKairosHere(db, survey))) return { ok: false, status: 400, error: KAIROS_REFUSAL.notOnSurvey };

  // Whether their group had met: worked out now, kept with the answers.
  const afterFirstSession = groupHasMet(await toldGroupOf(db, survey.runId, person.respondent.uid), now);

  const personRef = db.collection(SURVEY_PEOPLE_COLLECTION).doc(person.id);
  const surveyRef = db.collection(SURVEYS_COLLECTION).doc(survey.id);
  const answerRef = db.collection(SURVEY_ANSWERS_COLLECTION).doc();
  return db.runTransaction(async (tx): Promise<AnswerOutcome> => {
    const [personSnap, surveySnap] = await tx.getAll(personRef, surveyRef);
    const fresh = personSnap.exists ? normalizeSurveyPerson(personSnap.id, personSnap.data() ?? {}) : null;
    if (!fresh || fresh.token !== person.token) return { ok: false, status: 404, error: REFUSAL.noLink };
    if (fresh.answered) return { ok: false, status: 409, error: REFUSAL.answered };
    if (!surveySnap.exists) return { ok: false, status: 404, error: REFUSAL.noLink };
    if (!isOpen(normalizeSurvey(surveySnap.id, surveySnap.data() ?? {}), now)) {
      return { ok: false, status: 409, error: REFUSAL.closed };
    }
    tx.set(answerRef, {
      surveyId: survey.id,
      roundId: programmeOf(survey.audience).roundId,
      respondent: { kind: fresh.respondent.kind, uid: fresh.respondent.uid },
      answers,
      sentAt: FieldValue.serverTimestamp(),
      via,
      afterFirstSession,
    });
    tx.update(
      personRef,
      consented ? { answered: true, consents: said.consents, consentsAt: FieldValue.serverTimestamp() } : { answered: true },
    );
    if (typeof kairos === "boolean") {
      await writeKairosChoice(db, { uid: fresh.respondent.uid, shared: kairos, via: "survey" }, tx);
    }
    return { ok: true };
  });
}
