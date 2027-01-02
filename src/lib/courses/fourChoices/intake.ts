import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { listTermsForHub } from "@/lib/applications/handover/run";
import { INTAKE_SETTINGS_COLLECTION, intakeSettingsId } from "@/lib/applications/intakes/collections";
import { runNamingIfKnown } from "@/lib/applications/intakes/placing/intakeRun";
import type { SessionsMode } from "@/lib/applications/intakes/model";
import { isPerCourseReading, normaliseIntakeSettings } from "@/lib/applications/intakes/normalise";
import type { ApplicationForm } from "@/lib/applications/normalise";
import { courseEnrolmentId, normalizeCourseEnrolment, placementIsNamedTo, placementIsTold, type CourseEnrolmentDoc } from "@/lib/firestore/courseEnrolments";
import { namingProgrammeIn, type NamingProgramme } from "@/lib/courses/programmeLead";

/**
 * IS THIS RUN AN INTAKE'S COURSE, on a term whose courses each take their own
 * applications? The one question every part of a participant's four choices
 * asks before it does anything new: a run named by a combined form's
 * programme, or by nothing, keeps today's requests to go to another session
 * and to be excused, today's "Can't make it" and today's "Joining online",
 * exactly.
 *
 * Decided from the term that names the run (`namingProgrammeIn`, one
 * programme or nobody) and that term's own kind (`isPerCourseReading`), never
 * from anything a request says. Reads only.
 */

/** The intake that names a run, on a per-course term. */
export type RunIntake = { termId: string; intakeId: string; naming: NamingProgramme };

/** From terms already read. Pure. */
export function intakeOfRunIn(terms: readonly ApplicationForm[], runId: string): RunIntake | null {
  if (!runId) return null;
  const naming = namingProgrammeIn(terms, runId);
  if (!naming) return null;
  const term = terms.find((each) => each.round.id === naming.roundId);
  return term && isPerCourseReading(term) ? { termId: naming.roundId, intakeId: naming.programmeId, naming } : null;
}

/** Reading every term of either kind (`listTermsForHub`: one equality on one field for each kind). */
export async function readIntakeOfRun(db: Firestore, runId: string): Promise<RunIntake | null> {
  if (!runId || runId.includes("/")) return null;
  return intakeOfRunIn(await listTermsForHub(db), runId);
}

/** The course's kind could not be known (`readCourseKind`). */
export const KIND_UNKNOWN = "unknown" as const;

/** The intake that names the run, null for any other run, or not known. */
export type CourseKind = RunIntake | null | typeof KIND_UNKNOWN;

/**
 * THE COURSE'S KIND, FOR A CARD OR A PAGE THAT OFFERS NOTHING ON A GUESS: the
 * intake that names the run (`readIntakeOfRun`), or null for any other run.
 * When the terms cannot be read, the combined forms are asked alone, as the
 * house asks it wherever a failed read must not change a combined form's
 * course (`runNamedByIntakeIfKnown`): a run one of them names is a combined
 * form's (null), answered everything it is answered when every read works.
 * A run none of them names, a second read that fails too, and a second read
 * of the terms that now says an intake names it (whose intake is not handed
 * back) are `KIND_UNKNOWN`. Never throws.
 */
export async function readCourseKind(db: Firestore, runId: string): Promise<CourseKind> {
  return (await readCourse(db, runId)).kind;
}

/**
 * The course's kind as `readCourseKind` reads it, with what a press stores
 * and asks beside it from the same read: `naming`, the programme that names
 * the run (`namingProgrammeIn`: from every term, or, with the terms unread,
 * from the combined forms alone, so a combined form's course keeps its
 * programme), null when nothing names it or the kind is not known; and
 * `unread`, true only when the kind is not known because the combined forms
 * could not be read either.
 */
export type CourseRead = { kind: CourseKind; naming: NamingProgramme | null; unread: boolean };

/** `readCourseKind`, with the naming programme and why the kind is not known beside it (`CourseRead`). Never throws. */
export async function readCourse(db: Firestore, runId: string): Promise<CourseRead> {
  try {
    if (!runId || runId.includes("/")) return { kind: null, naming: null, unread: false };
    const terms = await listTermsForHub(db);
    return { kind: intakeOfRunIn(terms, runId), naming: namingProgrammeIn(terms, runId), unread: false };
  } catch {
    const named = await runNamingIfKnown(db, runId);
    return named.byIntake === false ? { kind: null, naming: named.naming, unread: false } : { kind: KIND_UNKNOWN, naming: null, unread: named.unread };
  }
}

/**
 * THE COURSE'S KIND FOR A PRESS ON A GROUP'S ADDRESS, read once, BEFORE the
 * transaction that writes (a read of the terms is never made inside one): the
 * run the group names as read now, and that run's kind (`readCourseKind`, so
 * a combined form's course is null with the per-course terms unread too).
 * Null when the group cannot be read or names no run: the press then takes
 * the kind as not known (`KIND_UNKNOWN`), as when neither the terms nor the
 * combined forms can be read. "Can't make it" then refuses nobody for it, a
 * learner's crafted press on a combined form's course included, and emails
 * nobody; joining online and the requests are refused with one sentence
 * (`COURSE_NOT_CHECKED`) and write nothing. Never throws.
 */
export async function readCourseKindOfGroup(db: Firestore, groupId: string): Promise<{ runId: string; kind: CourseKind } | null> {
  const read = await readCourseOfGroup(db, groupId);
  return read ? { runId: read.runId, kind: read.kind } : null;
}

/** `readCourseKindOfGroup`, with the rest of the read (`CourseRead`). Never throws. */
export async function readCourseOfGroup(db: Firestore, groupId: string): Promise<({ runId: string } & CourseRead) | null> {
  if (!groupId || groupId.includes("/")) return null;
  let runId: unknown;
  try {
    const snap = await db.collection("courseGroups").doc(groupId).get();
    runId = snap.exists ? snap.data()?.runId : null;
  } catch {
    return null;
  }
  if (typeof runId !== "string" || !runId || runId.includes("/")) return null;
  return { runId, ...(await readCourse(db, runId)) };
}

/** The kind and naming of a press whose read before it was made for another run, or could not be made: not known, so the press is refused. */
export const COURSE_NOT_KNOWN: CourseRead = { kind: KIND_UNKNOWN, naming: null, unread: false };

/** Whether a read kind is an intake's. */
export function intakeOf(kind: CourseKind): RunIntake | null {
  return kind === null || kind === KIND_UNKNOWN ? null : kind;
}

/**
 * Where an intake's sessions are held, from its settings
 * (`intakeSettings/{termId}__{intakeId}`): "either" when nothing readable is
 * stored, as the settings' own reader says.
 */
export async function readSessionsMode(db: Firestore, intake: Pick<RunIntake, "termId" | "intakeId">): Promise<SessionsMode> {
  let id: string;
  try {
    id = intakeSettingsId(intake.termId, intake.intakeId);
  } catch {
    return "either";
  }
  const snap = await db.collection(INTAKE_SETTINGS_COLLECTION).doc(id).get();
  return normaliseIntakeSettings(id, snap.exists ? snap.data() : {}).sessionsMode;
}

/** Whether a course of this kind offers joining online at all: a run no intake names reads "either". */
export function joiningOnlineOffered(mode: SessionsMode): boolean {
  return mode !== "in-person";
}

/**
 * WHETHER THE CALLER'S OWN PLACE IS ON AN INTAKE'S COURSE: an active
 * learner's place in a group on the run, told its group, read by their own
 * uid, on a run an intake of a per-course term names (`inGroup`: in that
 * group, for a group's address). The two request forms (to go to another session, to
 * be excused) ask it before anything is written, and answer one sentence when
 * it is: on such a course nobody needs to ask. Asked only of the caller's own
 * place, so somebody with no place there is answered as they always were.
 *
 * The course's kind is the one the press read before it (`readCourse`), so
 * nothing here reads a term: a combined form's course (null) refuses nobody
 * and reads no seat, and so does a kind not known, which every caller
 * refuses before it asks (`COURSE_NOT_CHECKED`).
 */
export async function ownPlaceIsOnIntake(db: Firestore, runId: string, uid: string, kind: CourseKind, inGroup: string | null = null): Promise<boolean> {
  if (intakeOf(kind) === null) return false;
  if (!runId || runId.includes("/") || !uid || uid.includes("/")) return false;
  const snap = await db.collection("courseEnrolments").doc(courseEnrolmentId(runId, uid)).get();
  if (!snap.exists) return false;
  const place = normalizeCourseEnrolment(snap.id, snap.data() ?? {});
  if (place.runId !== runId || place.uid !== uid || place.role !== "learner" || place.status !== "active") return false;
  return Boolean(place.groupId) && placementIsTold(place) && (inGroup === null || place.groupId === inGroup);
}

/**
 * WHETHER A PLACE HAS THE FOUR CHOICES AT ALL, by who it is named to: accepted,
 * or never asked (`placementIsNamedTo` with no staff, the group answer's one
 * rule, called here and never copied). Somebody asked to accept their group
 * and not yet accepted has none: the group answer comes first.
 */
export function hasTheChoices(place: Pick<CourseEnrolmentDoc, "groupReplyBy" | "groupAcceptedAt">): boolean {
  return placementIsNamedTo(place, { staff: false });
}
