import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { runProgrammeOf } from "@/lib/applications/handover/runProgramme";
import { KIND_UNKNOWN, readCourseKind } from "@/lib/courses/fourChoices/intake";
import { nextSessionAnswersFor, type NextSessionAnswers } from "@/lib/courses/nextSession/answers";
import { isMoveWeek } from "@/lib/courses/groupsByWeek";
import type { JoiningOnlineView } from "@/lib/courses/joiningOnline/model";
import { joiningOnlineFor } from "@/lib/courses/joiningOnline/seat";
import { getImpersonator, markerIsLive } from "@/lib/firebase/impersonation";
import type { SessionUser } from "@/lib/firebase/session";
import type { CourseEnrolmentDoc } from "@/lib/firestore/courseEnrolments";
import type { CourseGroupDoc } from "@/lib/firestore/courseGroups";
import type { CourseRunDoc } from "@/lib/firestore/courses";

/** What the pages' own gate (`getRunAccess`) answered, as much of it as this reads. */
type PageAccess = { isEnrolled: boolean; user: SessionUser; run: CourseRunDoc; enrolment: CourseEnrolmentDoc | null; groups: readonly CourseGroupDoc[] };

/**
 * WHAT A PARTICIPANT'S OWN PAGES FOR THE FOUR CHOICES ARE HANDED, on an
 * intake's course (the week's other sessions, missing a week, Your
 * sessions): the card's own answers (`nextSessionAnswersFor`, for the week
 * asked with `?week=N` when it is a week number, else the card's week), so a
 * page offers exactly what the card offers; whether an admin is looking as
 * the member; and the course's short name for the bar. The course's kind is
 * read ONCE, here, and handed to the card's answers, so the page and the
 * card it draws can never be of two kinds.
 *
 * Null for a run no intake of a per-course term names: a combined form's
 * pages are what they always were, and with the terms unread a run a
 * combined form names is still one (`readCourseKind` reads the combined
 * forms alone). `KIND_UNREAD` when which kind of course it is cannot be
 * known: a page then offers nothing to press, never today's request on a
 * guess (on an intake's course nobody would decide it). Only for somebody
 * taking part (`isEnrolled`); the pages send everybody else away first.
 */
export type IntakePageData = {
  answers: NextSessionAnswers;
  /**
   * "Joining online" for the session the page's week is about (the one they
   * are due at that week, the host's in a week they go to another group's),
   * as the card's own answer reads it (`joiningOnlineFor`): where the page's
   * "Join online" writes. Null when there is nothing to say about it.
   */
  online: JoiningOnlineView | null;
  /** A view-as session: drawn, and nothing can be pressed. */
  locked: boolean;
  name: string;
};

/** The course's kind could not be read. */
export const KIND_UNREAD = "unread" as const;

/** `?week=N` as a week number, or nothing. */
export function weekAsked(raw: string | string[] | undefined): number | undefined {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== "string" || !/^\d{1,3}$/.test(value)) return undefined;
  const week = Number(value);
  return isMoveWeek(week) ? week : undefined;
}

export async function intakePageData(db: Firestore, access: PageAccess, weekNumber?: number): Promise<IntakePageData | typeof KIND_UNREAD | null> {
  if (!access.isEnrolled) return null;
  const intake = await readCourseKind(db, access.run.id);
  if (intake === KIND_UNKNOWN) return KIND_UNREAD;
  if (!intake) return null;
  const now = new Date();
  const asked = { user: access.user, run: access.run, enrolment: access.enrolment, groups: access.groups, now };
  const [answers, programme, marker, weekOnline] = await Promise.all([
    nextSessionAnswersFor(db, {
      ...asked,
      takesPart: access.isEnrolled,
      ...(weekNumber === undefined ? {} : { weekNumber }),
      // The one read of the course's kind, the page's and the card's.
      kind: intake,
    }),
    runProgrammeOf(db, access.run.id).catch(() => null),
    getImpersonator(),
    // A week asked by number: that week's own "Joining online", as the card's answers read it for the four choices.
    weekNumber === undefined ? Promise.resolve(null) : joiningOnlineFor(db, { ...asked, weekNumber, kind: intake }).catch(() => null),
  ]);
  return {
    answers,
    online: weekNumber === undefined ? answers.joiningOnline : weekOnline,
    locked: markerIsLive(marker, access.user.uid),
    name: programme?.shortName || access.run.courseTitle.trim() || "your course",
  };
}
