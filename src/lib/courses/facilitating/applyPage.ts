import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { aboutYouFromAccount } from "@/lib/applications/applicant/account";
import { normaliseAvailability, usualConfirmedSince } from "@/lib/applications/availability/model";
import { loadApplyContext, readerOf } from "@/lib/applications/intakes/apply/context";
import type { ReadOnlyQuestion } from "@/lib/applications/intakes/apply/mine";
import type { AnswerValue } from "@/lib/applications/intakes/apply/model";
import { normaliseIntakeApplication } from "@/lib/applications/intakes/apply/normalise";
import type { QuestionProps } from "@/lib/applications/intakes/apply/props";
import { usualWeekOnFile } from "@/lib/applications/intakes/apply/timesOnFile";
import {
  AVAILABILITY_COLLECTION,
  INTAKE_APPLICATIONS_COLLECTION,
  INTAKE_SETTINGS_COLLECTION,
  availabilityId,
  intakeApplicationId,
  intakeSettingsId,
  isIdPart,
} from "@/lib/applications/intakes/collections";
import { normaliseIntakeSettings } from "@/lib/applications/intakes/normalise";
import { termRefusesWrites } from "@/lib/applications/intakes/writable";
import type { FormQuestion } from "@/lib/applications/intakes/formModel";
import { own } from "@/lib/applications/keys";
import { leadsOf, leadsWithStanding } from "@/lib/applications/leads";
import { questionSegments } from "@/lib/answers/questionMaths";
import type { CampusAnswer } from "@/lib/courses/campus";
import type { LeadNames } from "@/lib/courses/leadNames";
import { londonDayLabel } from "@/lib/courses/londonLabels";
import { standingUserOf } from "@/lib/courses/programmeLead";
import { londonDateKey } from "@/lib/courses/weekPlan";
import type { ShownCrest } from "@/lib/crests/resolve";
import type { SessionUser } from "@/lib/firebase/session";
import { firstWord } from "@/lib/firestore/applicationEmails";
import { courseEnrolmentId, normalizeCourseEnrolment } from "@/lib/firestore/courseEnrolments";
import { goByNameOf } from "@/lib/names/staffName";
import { isNamedWithStanding } from "@/lib/firebase/eligibility";
import type { FacilitatorApplication } from "./application";
import { isCollaboratorSession, readFacilitatorApplication, mayApplyToFacilitate } from "./applicationStore";
import { placeHeldElsewhere, secondPlaceNoAdminGave, secondPlaceRefusal } from "./coFacilitatorAnswer";
import { placeOnIntake, type PlaceOnIntake } from "./coFacilitatorPlace";
import * as C from "./coFacilitatorWords";
import type { SentOffer } from "./coFacilitatorWords";
import { isValidDateKey } from "@/lib/courses/weekPlan";
import { formatRunStartShort } from "@/lib/courses/window";
import { facilitatorFormIsOpen } from "./form";
import { readFacilitatorForm } from "./formStore";
import { standingHolds } from "./standing";
import { readStanding } from "./standingStore";

/**
 * THE PAGE A PERSON APPLIES TO FACILITATE ON (`/applications/<term>/<course>/facilitate`),
 * read for the signed-in person and nobody else.
 *
 * Everything is read by the session's own uid: their account (approved? a
 * confirmed university email?), their own application to facilitate the run
 * the intake names, and their own saved week and campuses; of the course only
 * its name, its term, its crest, its form for facilitators and the first
 * name of each lead who stands, the lead first and an intake's co-leads after
 * (said in the line after sending): their accounts are read for that alone.
 * Nothing the committee wrote about a person is read, and nobody else's
 * record.
 *
 * Every field is written out one by one: what leaves this file is what the
 * page may hand its client part, and nothing else of any record does.
 *
 * Once sent, an offer to co-facilitate on it (`offer`) is theirs to answer on
 * this page: the offer's words while it is open, and once answered, the
 * sentence their answer's email says. While it is open, their own record on
 * the intake and their own seat on the run are read, by the session's uid,
 * only to say whether it can still be answered: when what they held changed
 * since it was made, the card has no buttons and says why. When they hold
 * nothing on the intake, their own applications of the term and the intake's
 * settings (which courses it is held alongside) are read too, only to ask what
 * the answer asks of a second place in the term: one no admin gave draws the
 * card with no buttons and the sentence a press is told.
 */

type Course = { courseName: string; term: string; shownCrest: ShownCrest };

export type FacilitatePage =
  | { state: "missing" }
  | ({ state: "waiting" } & Course)
  /** A collaborator's session: no member's account, which approval never makes one. */
  | ({ state: "cannot-apply" } & Course)
  | ({ state: "confirm-email" } & Course)
  | ({ state: "closed" } & Course)
  /**
   * `waiting`: a decision is still to come and can be made, so the page says
   * the email will come; false once it is decided, or once nobody can decide
   * it (the course taken off its term, a term that takes no writes, or a
   * standing of theirs on the run that holds: they already facilitate it).
   */
  | ({ state: "sent"; leadFirstName: LeadNames; waiting: boolean; offer: SentOffer | null; answers: ReadOnlyQuestion[] } & Course)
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

/** The offer's day to answer by as the site says a day (its short weekday, day and month), or "" for none. */
const offerDay = (key: string | null) => (key && isValidDateKey(key) ? (formatRunStartShort(key) ?? key) : "");

/**
 * Where the person stands on the intake, as the answer to an offer to co-facilitate asks it (`placeOnIntake`): their
 * OWN record there and their OWN seat on the run, both by the session's uid, read only to say whether the offer can
 * still be answered. Nothing of either leaves this file, and no group is read or named.
 */
async function ownPlaceOnIntake(db: Firestore, termId: string, intakeId: string, runId: string, uid: string): Promise<PlaceOnIntake> {
  const [recordSnap, seatSnap] = await Promise.all([
    db.collection(INTAKE_APPLICATIONS_COLLECTION).doc(intakeApplicationId(termId, intakeId, uid)).get(),
    db.collection("courseEnrolments").doc(courseEnrolmentId(runId, uid)).get(),
  ]);
  const seat = seatSnap.exists ? normalizeCourseEnrolment(seatSnap.id, seatSnap.data() ?? {}) : null;
  return placeOnIntake(recordSnap.exists ? { id: recordSnap.id, raw: (recordSnap.data() ?? {}) as Record<string, unknown> } : null, seat);
}

/**
 * Why an answer to their open offer could only be refused, as the answer itself asks it, or null when it can be
 * answered: what they held on the intake changed since it was made (`placeOnIntake`), or, holding nothing there, a
 * second place in the term that no admin gave (their OWN applications of the term and the intake's list of courses held
 * alongside it, asked through the answer's own `placeHeldElsewhere` and `secondPlaceNoAdminGave`). The sentence is the
 * one a press is told; it names the other course, which is the person's own.
 */
async function offerRefusedWhy(
  db: Firestore,
  at: { termId: string; intakeId: string; runId: string; programmes: Readonly<Record<string, { name: string }>> },
  uid: string,
  offer: Pick<FacilitatorApplication, "offeredAsSecondPlace">,
): Promise<string | null> {
  const place = await ownPlaceOnIntake(db, at.termId, at.intakeId, at.runId, uid);
  if (place.kind === "refused") return C.PLACE_CHANGED;
  if (place.kind === "holds") return null;
  const [mine, settingsSnap] = await Promise.all([
    db.collection(INTAKE_APPLICATIONS_COLLECTION).where("termId", "==", at.termId).where("uid", "==", uid).get(),
    db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(at.termId, at.intakeId)).get(),
  ]);
  const settings = settingsSnap.exists ? normaliseIntakeSettings(settingsSnap.id, settingsSnap.data()) : null;
  const theirs = mine.docs.map((doc) => normaliseIntakeApplication(doc.id, doc.data()));
  const beside = secondPlaceNoAdminGave(offer, placeHeldElsewhere(at.termId, at.intakeId, uid, theirs, settings));
  return beside ? secondPlaceRefusal(at.programmes, beside) : null;
}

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

/** An intake never switched on whose form has no closing day, and no application to facilitate it by this person. */
async function unsharedFor(db: Firestore, entry: { applications: string }, termId: string, intakeId: string, runId: string, uid: string): Promise<boolean> {
  if (entry.applications !== "draft") return false;
  const [form, application] = await Promise.all([readFacilitatorForm(db, termId, intakeId), readFacilitatorApplication(db, runId, uid)]);
  return !form.closesOn && application === null;
}

export async function loadFacilitatePage(db: Firestore, user: SessionUser, termId: string, intakeId: string, now: Date): Promise<FacilitatePage> {
  if (!isIdPart(user.uid) || user.role === "rejected") return MISSING;
  const loaded = await loadApplyContext(db, readerOf(db), termId, intakeId, now, { withSets: false });
  if (!loaded.ok) return MISSING;
  const ctx = loaded.context;
  const runId = ctx.entry.runId;
  if (!runId) return MISSING;
  const course: Course = { courseName: ctx.entry.name, term: ctx.term.round.label, shownCrest: ctx.view.crest };

  // An intake never switched on, whose form for facilitators has no closing day yet, has not been shared: it is not
  // named to somebody with no application to facilitate it, as the course's own apply page names it to nobody.
  if (await unsharedFor(db, ctx.entry, termId, intakeId, runId, user.uid)) return MISSING;

  if (!mayApplyToFacilitate(user)) return (await isCollaboratorSession(db, user.uid)) ? { state: "cannot-apply", ...course } : { state: "waiting", ...course };
  const [account, application, form, weekSnap] = await Promise.all([
    db.collection("users").doc(user.uid).get(),
    readFacilitatorApplication(db, runId, user.uid),
    readFacilitatorForm(db, termId, intakeId),
    db.collection(AVAILABILITY_COLLECTION).doc(availabilityId(user.uid)).get(),
  ]);
  if (!account.exists || !aboutYouFromAccount(account.data()).universityEmailVerified) return { state: "confirm-email", ...course };

  // Closed as its routes refuse: the course taken off its term, the term archived or being destroyed.
  const takesNone = ctx.entry.closed || termRefusesWrites(ctx.stored) !== null;

  if (application?.sentAt) {
    // Already a facilitator of the run (added by hand, before or after applying): no decision can be made, so none is promised.
    const standing = application.decision === null && !takesNone ? await readStanding(db, runId, user.uid) : null;
    const facilitates = standing !== null && standingHolds(standing) && isNamedWithStanding(user, "courseFacilitating.uid", standing.uid);
    // Every lead of the intake (the lead first, then each co-lead) who still meets the bar a lead is held to, by the
    // first word of the name each goes by: one lead's name alone as before, every lead's when more than one stands.
    const leadSnaps = await Promise.all(leadsOf(ctx.entry).filter(isIdPart).map((uid) => db.collection("users").doc(uid).get()));
    const leadNames = leadSnaps.flatMap((snap) => {
      const data = snap.exists ? (snap.data() ?? {}) : null;
      const name = data && leadsWithStanding(standingUserOf(snap.id, data), ctx.entry) ? firstWord(goByNameOf(data) ?? "") : "";
      return name ? [name] : [];
    });
    const leadFirstName = leadNames.length > 1 ? leadNames : (leadNames[0] ?? null);
    // An offer to co-facilitate is theirs to answer here: its email's words until they do, then what they chose. One
    // whose answer could only be refused (what they held on the course when it was made has changed since: a place that
    // ended, an application or an offer of a place since; or a place taken on another course of the term since, beside
    // which no admin gave a second place) has no buttons: the sentence a press of either would be told.
    const title = C.offerTitle(course.courseName);
    const refused =
      application.decision === "co-facilitator" && application.answer === null
        ? await offerRefusedWhy(db, { termId, intakeId, runId, programmes: ctx.term.programmes }, user.uid, application)
        : null;
    const offer: SentOffer | null =
      application.decision !== "co-facilitator"
        ? null
        : application.answer !== null
          ? { state: "answered", title, line: C.ANSWER_LINE[application.answer](course.courseName) }
          : refused !== null
            ? { state: "closed", title, line: refused }
            : { state: "open", title, paragraphs: C.offerMiddle(offerDay(application.answerBy)) };
    return {
      state: "sent",
      ...course,
      leadFirstName,
      waiting: application.decision === null && !takesNone && !facilitates,
      offer,
      answers: application.questions.map((question) => ({
        id: question.id,
        segments: questionSegments(question.text),
        type: readOnlyType(question.type),
        value: own(application.answers, question.id) ?? null,
      })),
    };
  }

  // Closed as its routes refuse: the course taken off or a term that takes no writes (above), or the form not open.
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
