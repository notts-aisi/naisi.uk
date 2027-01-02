import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { runNamedByIntake } from "@/lib/applications/intakes/placing/intakeRun";
import { courseLeadsForThePerson, type CourseLeadForThePerson } from "@/lib/courses/askAgain/lead";
import { readAsks } from "@/lib/courses/askAgain/model";
import { programmeLedBy } from "@/lib/courses/programmeLead";
import { isAddressableId } from "@/lib/courses/registerAccess";
import { facilitatesOnRun } from "@/lib/courses/writtenAnswers/access";
import type { SessionUser } from "@/lib/firebase/session";
import { courseEnrolmentId, normalizeCourseEnrolment, placementIsTold } from "@/lib/firestore/courseEnrolments";
import { normalizeCourseGroup } from "@/lib/firestore/courseGroups";
import { TEAM_MESSAGE_KIND, type TeamAskDoc } from "@/lib/firestore/courseTeamAsks";
import { COURSE_WEEK_WORK_COLLECTION } from "@/lib/firestore/courseWeekWork";
import { normalizeCourseRun, type CourseRunDoc } from "@/lib/firestore/courses";
import { goesToWords } from "./words";

/**
 * THE COURSE A MESSAGE TO THE TEAM IS ABOUT, AND WHO THAT LETS READ IT.
 *
 * A person asked for a piece of their work again reads, on that piece's
 * card, "Not sure what’s wanted? Ask the team", whose link carries the
 * course (`askTheTeamAboutHref`, `/ask-the-team?course=<run id>`). A message
 * sent from there reaches NAISI's admins AND that course's lead, and nobody
 * else. A message sent from anywhere else reaches the admins alone, as it
 * always has, and is stored exactly as it always was.
 *
 * WHO MAY NAME A COURSE (`courseTheSenderMayName`), decided on the server
 * from the sender's own records, by the page that draws the form and again
 * by the send route. A course is kept only when all of these hold:
 *
 *  - an intake of a per-course term names its run (`runNamedByIntake`): a
 *    combined form's course asks for nothing again, so it has no card;
 *  - the run exists and is not being destroyed;
 *  - the sender holds a live, told learner's place on it, or facilitates one
 *    of its live groups (asked again about their own work there);
 *  - and the sender has been asked for a piece of their own work again on
 *    it (an ask on one of their own week records of the run): the card that
 *    carries the course is drawn only then.
 *
 * Anything else is NO COURSE: the message is stored, read and told about
 * exactly as one sent from anywhere else (admins alone), and the sender is
 * answered the same either way, so nothing tells a stranger whether a run
 * exists or what they are on. An access ask never carries a course, whatever
 * its body says (`./model.ts` drops one).
 *
 * THE SEND KEEPS THE COURSE ONLY WHEN THE FORM NAMED A LEAD AND ONE STILL
 * STANDS (`courseTheMessageKeeps`): the form names who leads through
 * `courseLeadsForThePerson` and sends back whether it named one
 * (`namedLead`), and the send asks that same reader again at the moment it
 * writes. When the form said "Goes to NAISI’s admins.", or no lead stands at
 * the send, the message keeps no course, so no lead named later, or between
 * loading the form and pressing Send, ever reads it.
 *
 * WHO READS A MESSAGE THAT NAMES A COURSE (`leadReadsTeamMessage`): every
 * admin, as every message; and whoever stands as that course's lead WHEN IT
 * IS READ (`programmeLedBy`, the one place a lead's standing is put), for
 * that message alone, while the course is there and not being destroyed:
 * listed, read, taken and replied to through the admins' own gates. After a
 * change of lead the next lead reads it and the one before does not; a lead
 * who no longer stands, the lead of any other course, and every lead once
 * the course is gone, is refused as before. No facilitator, reviewer or
 * member reads one.
 *
 * WHO IS TOLD: the admins who switched on "Email me about messages to the
 * team", as for any message, and every standing lead of the course who has
 * not switched off the same switch on their own account, on for a lead
 * until they do (`./ask.ts`, through `readRunLeads`, and
 * `wantsRequestEmails`). A lead is offered that switch only where a card can email
 * them (`coursesACardCanCarry`). The course's standing leads read the
 * message on the Requests page, whether or not they are emailed.
 */

/** Most groups a run has, read to know whom it has facilitating. */
const MAX_GROUPS = 50;

/** Most of one person's week records on a run, read to find an ask: more weeks than any course has. */
const MAX_WEEKS = 60;

/** Longest a run's id may be. */
const MAX_RUN_ID = 128;

/**
 * The course this sender may name on a message, as its run, or null (see the
 * module comment): read from the sender's own records alone.
 */
export async function courseTheSenderMayName(db: Firestore, uid: string, runId: string): Promise<CourseRunDoc | null> {
  if (!isAddressableId(uid) || !isAddressableId(runId) || runId.length > MAX_RUN_ID) return null;
  const [runSnap, placeSnap, groupSnaps, weekSnaps] = await Promise.all([
    db.collection("courseRuns").doc(runId).get(),
    db.collection("courseEnrolments").doc(courseEnrolmentId(runId, uid)).get(),
    db.collection("courseGroups").where("runId", "==", runId).limit(MAX_GROUPS).get(),
    db.collection(COURSE_WEEK_WORK_COLLECTION).where("uid", "==", uid).where("runId", "==", runId).limit(MAX_WEEKS).get(),
  ]);
  if (!runSnap.exists || runSnap.data()?.destroying === true) return null;
  // Asked for a piece of their own work again on this course: the card that carries the course is drawn only then.
  const asked = weekSnaps.docs.some((doc) => {
    const data = (doc.data() ?? {}) as Record<string, unknown>;
    return data.uid === uid && data.runId === runId && readAsks(data).size > 0;
  });
  if (!asked) return null;
  const liveGroups = groupSnaps.docs
    .map((doc) => normalizeCourseGroup(doc.id, doc.data() ?? {}))
    .filter((group) => group.runId === runId && !group.archived);
  const place = placeSnap.exists ? normalizeCourseEnrolment(placeSnap.id, placeSnap.data() ?? {}) : null;
  const seated =
    place !== null &&
    place.uid === uid &&
    place.runId === runId &&
    place.role === "learner" &&
    place.status === "active" &&
    place.groupId !== null &&
    liveGroups.some((group) => group.id === place.groupId) &&
    placementIsTold(place);
  if (!seated && !facilitatesOnRun(uid, liveGroups)) return null;
  // Decided once per run: only a course an intake of a per-course term names asks for a piece again.
  if (!(await runNamedByIntake(db, runId))) return null;
  return normalizeCourseRun(runSnap.id, runSnap.data() ?? {});
}

/**
 * The course a sender may name, with its standing leads as the person is told
 * of them, or null. The ONE read behind both the form's sentence and what the
 * send keeps (`courseOfTheForm`, `courseTheMessageKeeps`), so the two can
 * never disagree. A failed read throws.
 */
async function cardCourseOf(db: Firestore, uid: string, runId: string): Promise<{ run: CourseRunDoc; leads: CourseLeadForThePerson[] } | null> {
  const run = await courseTheSenderMayName(db, uid, runId);
  if (!run) return null;
  return { run, leads: await courseLeadsForThePerson(db, run.id) };
}

/**
 * The course the form was opened about, as the form draws it: the run it
 * carries, who the message goes to, and whether that names a lead (sent back
 * with the message as `namedLead`, exactly when `goesTo` names one).
 */
export type CardCourse = { runId: string; goesTo: string; namesLead: boolean };

/**
 * The course an "asked again" card's link named, for the form opened from
 * it, or null when the reader may not name it (the form then draws exactly
 * what it draws from anywhere else, and carries no course). Who it goes to is
 * the course's standing leads by first name, read through the one place the
 * person is told who leads (`courseLeadsForThePerson`).
 */
export async function courseOfTheForm(db: Firestore, user: SessionUser, runId: string): Promise<CardCourse | null> {
  const card = await cardCourseOf(db, user.uid, runId);
  if (!card) return null;
  return {
    runId: card.run.id,
    goesTo: goesToWords({ leadFirstNames: card.leads.map((lead) => lead.firstName), courseName: card.run.courseTitle }),
    namesLead: card.leads.length > 0,
  };
}

/**
 * The course a message sent from a card KEEPS, decided inside the send, or
 * null. Kept only when the form NAMED a lead to the person (`formNamedLead`,
 * the press's own yes or no), the sender may name the course, AND a lead of
 * it still stands at the moment it is sent, read through the same reader
 * that names the lead to the form. So a message whose form said "Goes to
 * NAISI’s admins." keeps no course, even when a lead was named or restored
 * between loading the form and pressing Send, and is stored and read as one
 * with none: admins alone, then and always. The yes or no can only narrow:
 * false or missing keeps nothing, and true keeps nothing without a lead.
 */
export async function courseTheMessageKeeps(db: Firestore, uid: string, runId: string, formNamedLead: boolean): Promise<string | null> {
  if (!formNamedLead) return null;
  const card = await cardCourseOf(db, uid, runId);
  return card && card.leads.length > 0 ? card.run.id : null;
}

/**
 * Whether somebody who is not an admin reads this message, takes it and
 * replies to it: a standing lead of the course a message sent from an
 * "asked again" card names, and nobody else. Never an access ask, and never a
 * message that names no course. Asked of the one message by every gate on
 * the staff side (its page, Take it, the reply); the Requests page's list
 * keeps the messages of the runs `programmeLedBy` admits the reader on, the
 * same answer read once for every run they lead.
 */
export async function leadReadsTeamMessage(db: Firestore, actor: SessionUser, message: TeamAskDoc): Promise<boolean> {
  if (message.kind !== TEAM_MESSAGE_KIND || message.aboutRunId === "") return false;
  if ((await programmeLedBy(db, actor, message.aboutRunId)) === null) return false;
  // A course that is gone or being destroyed has no lead who reads its messages; admins read them as any.
  return (await coursesTheirLeadReads(db, [message.aboutRunId])).length === 1;
}

/**
 * Of these runs, those whose lead reads the messages from a card that name
 * them: the run is there and not being destroyed (its destroy ends by
 * deleting it, while the intake may still name it). One read of them all.
 * The Requests page's list asks it of every run the reader leads, the same
 * answer `leadReadsTeamMessage` gives of one message.
 */
export async function coursesTheirLeadReads(db: Firestore, runIds: readonly string[]): Promise<string[]> {
  const wanted = [...new Set(runIds)].filter((id) => isAddressableId(id) && id.length <= MAX_RUN_ID);
  if (wanted.length === 0) return [];
  const snaps = await db.getAll(...wanted.map((id) => db.collection("courseRuns").doc(id)));
  return snaps.filter((snap) => snap.exists && snap.data()?.destroying !== true).map((snap) => snap.id);
}

/**
 * Of these runs, those a message sent from a card can carry, and so email
 * their standing leads about: the card's own test of a course
 * (`courseTheSenderMayName`), the run there and not being destroyed
 * (`coursesTheirLeadReads`) and named by an intake of a per-course term
 * (`runNamedByIntake`). A combined form's course, and a run being destroyed,
 * is never one. Asked by the Requests page and the switch route of a lead's
 * runs (`ledRuns`), so the switch is drawn and accepted only where it can
 * email them.
 */
export async function coursesACardCanCarry(db: Firestore, runIds: readonly string[]): Promise<string[]> {
  const carried: string[] = [];
  for (const runId of await coursesTheirLeadReads(db, runIds)) {
    if (await runNamedByIntake(db, runId)) carried.push(runId);
  }
  return carried;
}
