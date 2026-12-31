import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { runNamedByIntake } from "@/lib/applications/intakes/placing/intakeRun";
import { courseLeadsForThePerson } from "@/lib/courses/askAgain/lead";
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
 * WHO READS A MESSAGE THAT NAMES A COURSE (`leadReadsTeamMessage`): every
 * admin, as every message; and a standing lead of that course
 * (`programmeLedBy`, the one place a lead's standing is put), for that
 * message alone: listed, read, taken and replied to through the admins' own
 * gates. A lead who no longer stands, and the lead of any other course, is
 * refused as before. No facilitator, reviewer or member reads one.
 *
 * WHO IS TOLD: nobody new. The admins who switched on "Email me about
 * messages to the team" are emailed as for any message; the lead reads it on
 * the Requests page.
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
  const holdsPlace =
    place !== null &&
    place.uid === uid &&
    place.runId === runId &&
    place.role === "learner" &&
    place.status === "active" &&
    place.groupId !== null &&
    liveGroups.some((group) => group.id === place.groupId) &&
    placementIsTold(place);
  if (!holdsPlace && !facilitatesOnRun(uid, liveGroups)) return null;
  // Decided once per run: only a course an intake of a per-course term names asks for a piece again.
  if (!(await runNamedByIntake(db, runId))) return null;
  return normalizeCourseRun(runSnap.id, runSnap.data() ?? {});
}

/** The course the form was opened about, as the form draws it: the run it carries, and who the message goes to. */
export type CardCourse = { runId: string; goesTo: string };

/**
 * The course an "asked again" card's link named, for the form opened from
 * it, or null when the reader may not name it (the form then draws exactly
 * what it draws from anywhere else, and carries no course). Who it goes to is
 * the course's standing leads by first name, read through the one place the
 * person is told who leads (`courseLeadsForThePerson`).
 */
export async function courseOfTheForm(db: Firestore, user: SessionUser, runId: string): Promise<CardCourse | null> {
  const run = await courseTheSenderMayName(db, user.uid, runId);
  if (!run) return null;
  const leads = await courseLeadsForThePerson(db, run.id);
  return { runId: run.id, goesTo: goesToWords({ leadFirstNames: leads.map((lead) => lead.firstName), course: run.courseTitle }) };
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
  return (await programmeLedBy(db, actor, message.aboutRunId)) !== null;
}
