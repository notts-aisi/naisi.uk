import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { aboutYouFromAccount } from "@/lib/applications/applicant/account";
import { normaliseAvailability, usualConfirmedSince } from "@/lib/applications/availability/model";
import { loadApplyContext, readerOf } from "@/lib/applications/intakes/apply/context";
import type { ReadOnlyQuestion } from "@/lib/applications/intakes/apply/mine";
import type { AnswerValue } from "@/lib/applications/intakes/apply/model";
import type { QuestionProps } from "@/lib/applications/intakes/apply/props";
import { usualWeekOnFile } from "@/lib/applications/intakes/apply/timesOnFile";
import { AVAILABILITY_COLLECTION, availabilityId, isIdPart } from "@/lib/applications/intakes/collections";
import { termRefusesWrites } from "@/lib/applications/intakes/writable";
import type { FormQuestion } from "@/lib/applications/intakes/formModel";
import { own } from "@/lib/applications/keys";
import { questionSegments } from "@/lib/answers/questionMaths";
import type { CampusAnswer } from "@/lib/courses/campus";
import { londonDayLabel } from "@/lib/courses/londonLabels";
import { londonDateKey } from "@/lib/courses/weekPlan";
import type { ShownCrest } from "@/lib/crests/resolve";
import type { SessionUser } from "@/lib/firebase/session";
import { firstWord } from "@/lib/firestore/applicationEmails";
import { goByNameOf } from "@/lib/names/staffName";
import { isCollaboratorSession, readFacilitatorApplication, mayApplyToFacilitate } from "./applicationStore";
import { facilitatorFormIsOpen } from "./form";
import { readFacilitatorForm } from "./formStore";

/**
 * THE PAGE A PERSON APPLIES TO FACILITATE ON (`/applications/<term>/<course>/facilitate`),
 * read for the signed-in person and nobody else.
 *
 * Everything is read by the session's own uid: their account (approved? a
 * confirmed university email?), their own application to facilitate the run
 * the intake names, and their own saved week and campuses; of the course only
 * its name, its term, its crest, its form for facilitators and its lead's
 * first name (said in the line after sending). Nothing the committee wrote
 * about a person is read, and nobody else's record.
 *
 * Every field is written out one by one: what leaves this file is what the
 * page may hand its client part, and nothing else of any record does.
 */

type Course = { courseName: string; term: string; shownCrest: ShownCrest };

export type FacilitatePage =
  | { state: "missing" }
  | ({ state: "waiting" } & Course)
  /** A collaborator's session: no member's account, which approval never makes one. */
  | ({ state: "cannot-apply" } & Course)
  | ({ state: "confirm-email" } & Course)
  | ({ state: "closed" } & Course)
  | ({ state: "sent"; leadFirstName: string | null; answers: ReadOnlyQuestion[] } & Course)
  | ({
      state: "open";
      /** The closing day as the site says a day (`londonDayLabel`). */
      closesOn: string;
      questions: QuestionProps[];
      /** Their saved draft's answers, by question id, to questions still on the form. */
      answers: Record<string, AnswerValue>;
      /** Whether their record has been started: the first save makes it. */
      started: boolean;
      /** Their usual week as stored, and their campuses: the free page's parts draw them. */
      usual: string[];
      campuses: CampusAnswer;
      /** When they confirmed their week, as the site says a day, while it counts for this application (since they started it). */
      confirmedOn: string | null;
    } & Course);

const MISSING: FacilitatePage = { state: "missing" };

function questionProps(question: FormQuestion): QuestionProps {
  return {
    id: question.id,
    segments: questionSegments(question.text),
    help: question.help,
    type: question.type,
    options: [...question.options],
    minWords: question.minWords,
    maxWords: question.maxWords,
    required: question.required,
    ...(question.googleOnly === true ? { googleOnly: true } : {}),
  };
}

const readOnlyType = (type: FormQuestion["type"]): ReadOnlyQuestion["type"] => (type === "grid" ? "long" : type);

export async function loadFacilitatePage(db: Firestore, user: SessionUser, termId: string, intakeId: string, now: Date): Promise<FacilitatePage> {
  if (!isIdPart(user.uid) || user.role === "rejected") return MISSING;
  const loaded = await loadApplyContext(db, readerOf(db), termId, intakeId, now, { withSets: false });
  if (!loaded.ok) return MISSING;
  const ctx = loaded.context;
  const runId = ctx.entry.runId;
  if (!runId) return MISSING;
  const course: Course = { courseName: ctx.entry.name, term: ctx.term.round.label, shownCrest: ctx.view.crest };

  if (!mayApplyToFacilitate(user)) return (await isCollaboratorSession(db, user.uid)) ? { state: "cannot-apply", ...course } : { state: "waiting", ...course };
  const [account, application, form, weekSnap] = await Promise.all([
    db.collection("users").doc(user.uid).get(),
    readFacilitatorApplication(db, runId, user.uid),
    readFacilitatorForm(db, termId, intakeId),
    db.collection(AVAILABILITY_COLLECTION).doc(availabilityId(user.uid)).get(),
  ]);
  if (!account.exists || !aboutYouFromAccount(account.data()).universityEmailVerified) return { state: "confirm-email", ...course };

  if (application?.sentAt) {
    const lead = ctx.entry.leadUid && isIdPart(ctx.entry.leadUid) ? await db.collection("users").doc(ctx.entry.leadUid).get() : null;
    const leadFirstName = lead?.exists ? firstWord(goByNameOf(lead.data()) ?? "") || null : null;
    return {
      state: "sent",
      ...course,
      leadFirstName,
      answers: application.questions.map((question) => ({
        id: question.id,
        segments: questionSegments(question.text),
        type: readOnlyType(question.type),
        value: own(application.answers, question.id) ?? null,
      })),
    };
  }

  // Closed as its routes refuse: the course taken off its term, the term archived or being destroyed, or the form not open.
  const takesNone = ctx.entry.closed || termRefusesWrites(ctx.stored) !== null;
  if (takesNone || !facilitatorFormIsOpen(form, londonDateKey(now)) || !form.closesOn) return { state: "closed", ...course };

  const answers: Record<string, AnswerValue> = {};
  for (const question of form.questions) {
    const value = own(application?.answers ?? {}, question.id);
    if (value !== undefined) answers[question.id] = value;
  }
  const weekData: Record<string, unknown> | null = weekSnap.exists ? ((weekSnap.data() ?? null) as Record<string, unknown> | null) : null;
  const record = normaliseAvailability(weekData ?? {});
  const confirmedAt = application?.startedAt ? usualConfirmedSince(record, application.startedAt) : null;
  return {
    state: "open",
    ...course,
    closesOn: londonDayLabel(new Date(`${form.closesOn}T12:00:00Z`)),
    questions: form.questions.map(questionProps),
    answers,
    started: application !== null,
    usual: usualWeekOnFile(weekData),
    campuses: { mainCampus: record.mainCampus, weekdayCampuses: record.weekdayCampuses, weekendCampuses: record.weekendCampuses },
    confirmedOn: confirmedAt ? londonDayLabel(new Date(confirmedAt)) : null,
  };
}
