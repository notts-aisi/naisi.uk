import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import type { CourseEnrolmentDoc } from "@/lib/firestore/courseEnrolments";
import type { CourseGroupDoc } from "@/lib/firestore/courseGroups";
import type { CourseRunDoc } from "@/lib/firestore/courses";
import type { CantMakeItView } from "../cantMakeIt/model";
import { cantMakeItFor } from "../cantMakeIt/seat";
import type { ExcusedOwnView } from "../excused/own";
import { excusedFor } from "../excused/own";
import { KIND_UNKNOWN, hasTheChoices, readCourse, type CourseKind, type CourseRead, type RunIntake } from "../fourChoices/intake";
import { fourChoicesFor } from "../fourChoices/load";
import { ACCEPT_GROUP_FIRST, COURSE_NOT_CHECKED } from "../fourChoices/words";
import type { FourChoicesView } from "../fourChoices/model";
import type { JoiningOnlineView } from "../joiningOnline/model";
import { joiningOnlineFor } from "../joiningOnline/seat";
import { anotherSessionFor, type AnotherSessionView } from "../visitRequest/own";

/**
 * WHAT THE CARD FOR A PERSON'S NEXT SESSION CAN BE TOLD, worked out on the
 * server, once, for both places the card is drawn: their programme page
 * (`/learn/[runId]`, handed to the page's client part) and Home (which learns
 * the run in the browser, so it asks `GET /api/courses/runs/[runId]/next-session`,
 * whose answer is this). Nothing here is worked out twice.
 *
 *  - `cantMakeIt`: today's instant "Can't make it" (`cantMakeItFor`), for
 *    somebody who facilitates the group they hold a place in.
 *  - `joiningOnline`: "I'm joining online" (`joiningOnlineFor`), for a
 *    session held in a room, the host's in a visit week.
 *  - `excused`: each of their sessions as the card needs it and their own
 *    requests (`excusedFor`), which decides the way in.
 *  - `anotherSession`: "Go to another session this week", a request of
 *    theirs to go to another group's session waiting or declined, and those
 *    requests as "Your requests" lists them (`anotherSessionFor`).
 *  - `fourChoices`: on an intake's course, the card's four choices and the
 *    facts beside each (`fourChoicesFor`): the week's other sessions to go
 *    to, joining online where the course allows it, missing the week, and
 *    who decides a move for good. Null on a course a combined form names.
 *  - `acceptGroupFirst`: on an intake's course, for somebody asked to accept
 *    their group who has not, the routes' own sentence ("Accept your group
 *    first."), drawn where "Can't make it" would be, so no way in that those
 *    routes refuse is offered. Null for everybody else, every combined form
 *    included (nobody there is asked to accept a group).
 *  - `onIntake`: whether the course is an intake's, on a term whose courses
 *    each take their own applications, from the one read of the terms the
 *    two answers above make (`readCourseKind`). The card chooses between
 *    the four choices and the older requests by THIS, never by whether the
 *    four choices came back: after the course's last session, or when the
 *    four choices could not be read, a participant there is offered nothing
 *    rather than a request those routes refuse. False for a place in no
 *    group (nothing is read) and on a combined form's course.
 *  - `courseNotChecked`: present only when the course's kind could not be
 *    known, and then the one sentence every press about their sessions
 *    answers then ("We couldn’t check your course just now. Try again in a
 *    moment."), drawn in place of the choices; every other answer is
 *    nothing. Absent whenever the kind is known, so every other answer is
 *    exactly what it always was.
 *
 * Only for somebody taking part (`takesPart`: a live learner's place, the
 * page gate's `isEnrolled`); nobody else is answered anything. Each read that
 * fails draws nothing, as the programme page always has. When the terms
 * cannot be read, the combined forms are read alone: a run one of them names
 * is answered exactly what a combined form's course is answered, every other
 * answer read as it always was, and the one read is handed to the answers
 * that ask it, so none of them reads a term again. When the kind cannot be
 * known (no combined form names the run, or the combined forms could not be
 * read either) every answer is nothing and the card is handed the one
 * sentence (`courseNotChecked`): nothing is offered that its route would
 * refuse then, neither the four choices nor a request.
 */
export type NextSessionAnswers = {
  cantMakeIt: CantMakeItView | null;
  joiningOnline: JoiningOnlineView | null;
  excused: ExcusedOwnView | null;
  anotherSession: AnotherSessionView | null;
  fourChoices: FourChoicesView | null;
  acceptGroupFirst: string | null;
  onIntake: boolean;
  /** Only when the course's kind could not be known: the one sentence the card draws in place of the choices (`COURSE_NOT_CHECKED`). */
  courseNotChecked?: string;
};

export const NO_ANSWERS: NextSessionAnswers = { cantMakeIt: null, joiningOnline: null, excused: null, anotherSession: null, fourChoices: null, acceptGroupFirst: null, onIntake: false };

/**
 * Somebody asked to accept their group who has not, on an intake's course:
 * the sentence every route of the four choices refuses them with. Asks the
 * terms only for such a place (on a combined form nobody is asked).
 */
async function acceptFirstFor(input: { enrolment: CourseEnrolmentDoc | null }, intake: Promise<RunIntake | null>): Promise<string | null> {
  if (!input.enrolment?.groupId || hasTheChoices(input.enrolment)) return null;
  return (await intake) !== null ? ACCEPT_GROUP_FIRST : null;
}

export async function nextSessionAnswersFor(
  db: Firestore | undefined,
  input: {
    user: SessionUser;
    run: CourseRunDoc;
    enrolment: CourseEnrolmentDoc | null;
    groups: readonly CourseGroupDoc[];
    takesPart: boolean;
    now: Date;
    /**
     * A week of theirs to say the four choices for ("Your sessions"), with
     * that week's own "Joining online" answer; absent for the card's own
     * week. Every other answer is the next session's either way.
     */
    weekNumber?: number;
    /**
     * The course's kind, when the page asking has read it already
     * (`readCourseKind`): the card's answers and the page then go by the one
     * read, so a page never draws one kind's card inside the other kind's
     * page. Absent, it is read here.
     */
    kind?: CourseKind;
  },
): Promise<NextSessionAnswers> {
  if (!db || !input.takesPart) return NO_ANSWERS;
  const asked = { user: input.user, run: input.run, enrolment: input.enrolment, groups: input.groups, now: input.now };
  // The course's kind, read once for a place in a group and handed to the
  // answers that ask it (`readCourse`, which never throws: with the terms
  // unread, a run a combined form names is a combined form's, as always,
  // with its naming programme). A kind the page handed is asked no further.
  const course: Promise<CourseRead | null> = !input.enrolment?.groupId || input.kind !== undefined ? Promise.resolve(null) : readCourse(db, input.run.id);
  const kind: Promise<CourseKind> = !input.enrolment?.groupId
    ? Promise.resolve(null)
    : input.kind !== undefined
      ? Promise.resolve(input.kind)
      : course.then((read) => read?.kind ?? null);
  const intake = kind.then((each) => (each === KIND_UNKNOWN ? null : each));
  // Reads that do not depend on each other, asked together; the four
  // choices take the card's own "Joining online" answer, so the two agree
  // (or, for a week asked about, that week's own answer).
  const online = kind.then((each) => joiningOnlineFor(db, { ...asked, kind: each })).catch(() => null);
  const weekOnline = input.weekNumber === undefined ? online : kind.then((each) => joiningOnlineFor(db, { ...asked, weekNumber: input.weekNumber, kind: each })).catch(() => null);
  const [cantMakeIt, joiningOnline, excused, anotherSession, fourChoices, acceptGroupFirst] = await Promise.all([
    cantMakeItFor(db, asked).catch(() => null),
    online,
    excusedFor(db, asked).catch(() => null),
    course.then((read) => anotherSessionFor(db, read ? { ...asked, kindRead: read } : asked)).catch(() => null),
    weekOnline.then((said) => fourChoicesFor(db, { ...asked, online: said, intake, ...(input.weekNumber === undefined ? {} : { weekNumber: input.weekNumber }) })).catch(() => null),
    acceptFirstFor(asked, intake).catch(() => null),
  ]);
  const read = await kind;
  // Not known: nothing is offered that its route would refuse, and the card says why in one sentence.
  if (read === KIND_UNKNOWN) return { ...NO_ANSWERS, courseNotChecked: COURSE_NOT_CHECKED };
  return { cantMakeIt, joiningOnline, excused, anotherSession, fourChoices, acceptGroupFirst, onIntake: read !== null };
}
