import "server-only";
import type { DocumentSnapshot, Firestore } from "firebase-admin/firestore";
import { AVAILABILITY_GRID, normaliseAvailability, readDays, usualConfirmedSince } from "@/lib/applications/availability/model";
import { lengthFromGroups } from "@/lib/applications/handover/times";
import { isId } from "@/lib/applications/keys";
import type { CampusAnswer } from "@/lib/courses/campus";
import { londonDayLabel } from "@/lib/courses/londonLabels";
import { londonDateKey } from "@/lib/courses/weekPlan";
import type { ShownCrest } from "@/lib/crests/resolve";
import { courseApplicationId, normalizeCourseApplication } from "@/lib/firestore/courseApplications";
import { courseEnrolmentId, normalizeCourseEnrolment, placementIsTold } from "@/lib/firestore/courseEnrolments";
import { normalizeCourseGroup } from "@/lib/firestore/courseGroups";
import { normalizeCourseRun } from "@/lib/firestore/courses";
import { confirmedForStanding, standingHolds } from "@/lib/courses/facilitating/standing";
import { readStanding } from "@/lib/courses/facilitating/standingStore";
import { isNamedWithStanding } from "@/lib/firebase/eligibility";
import type { SessionUser } from "@/lib/firebase/session";
import {
  AVAILABILITY_COLLECTION,
  INTAKE_APPLICATIONS_COLLECTION,
  INTAKE_SETTINGS_COLLECTION,
  availabilityId,
  intakeApplicationId,
  intakeSettingsId,
  isIdPart,
} from "../collections";
import type { SessionsMode } from "../model";
import { normaliseIntakeSettings } from "../normalise";
import { loadApplyContext, readerOf } from "./context";
import { normaliseIntakeApplication } from "./normalise";
import { placeByDay } from "./offerDays";
import { placingHoldOf, type PlacingSeat } from "./placing";
import { usualWeekOnFile } from "./timesOnFile";

/**
 * THE PAGE THAT ASKS A PERSON WITH A PLACE WHETHER THEIR WEEK IS STILL RIGHT
 * (`/applications/<term>/<course>/free`), read for the signed-in person and
 * nobody else.
 *
 * Everything is read by the session's own uid, from the person's own records
 * and the course's: their application on the intake (what they were sent and
 * what they answered), their seat on the intake's run and their row on it,
 * their saved week and campuses, and of the course only its name, its crest,
 * how its sessions are held, the length its groups last and the day groups go
 * out. Nothing the committee wrote about a person is read, and nothing of
 * anybody else's.
 *
 * The page is theirs while they hold a place on the intake, for placing
 * (`placingHoldOf`): said yes, accepted an invitation, or in one of the run's
 * groups. It is also theirs, with no place, while they hold a STANDING as a
 * facilitator of the intake's run that has not ended
 * (`src/lib/courses/facilitating/standing.ts`), asked of the signed-in
 * caller's own session (`caller`) and still standing (an approved account):
 * a facilitator gives their week and campuses here. Which confirmation counts
 * is the standing's own rule (`confirmedForStanding`): one made after they
 * were added by hand, or any they hold when they came by an invitation or an
 * application (both ask the week as they answer). Anybody else, an offer
 * not yet answered included, gets "missing", which the page draws as the
 * application pages' own "nothing here".
 *
 * Every field is written out one by one: what leaves this file is what the
 * page may hand its client part, and nothing else of any record does.
 */

export type FreeConfirmPage =
  | { state: "missing" }
  | {
      state: "page";
      courseName: string;
      term: string;
      /** The course's crest as its pages show it, or null for the NAISI emblem. */
      shownCrest: ShownCrest;
      /**
       * What the line under the title is made of (`sessionLine`): the one length every group of the run with a time
       * lasts, in minutes (null when no group has a time yet, or they differ), and where the intake's sessions are held.
       */
      session: { minutes: number | null; mode: SessionsMode };
      /** Their usual week as stored: seven days of the grid. */
      usual: string[];
      /** Their main campus and the two lists, as stored. */
      campuses: CampusAnswer;
      /** The week sent with their application on this intake, as seven days, or null when none was sent. */
      applicationWeek: string[] | null;
      /**
       * The day they will be placed in a group by, as the site says a day (`placeByDay`, the function the email that links
       * here asks too): their own offer's promised day while it is to come, else the run's day while that is. Null once
       * they are in a group they have been told about, or with neither day to come.
       */
      placeBy: string | null;
      /** "Thu 17 Jun": when they said their week is right, while that counts for this place (`usualConfirmedSince`). */
      confirmedOn: string | null;
    };

const MISSING: FreeConfirmPage = { state: "missing" };

const read = (snap: DocumentSnapshot | null): Record<string, unknown> | null =>
  snap && snap.exists ? ((snap.data() ?? {}) as Record<string, unknown>) : null;

/** The week sent with the application as seven days of the grid, or null when it was not sent on this grid. */
function sentWeek(mask: { startMinute: number; endMinute: number; slotMinutes: number; days: string[] } | null | undefined): string[] | null {
  if (!mask) return null;
  const sameGrid =
    mask.startMinute === AVAILABILITY_GRID.startMinute &&
    mask.endMinute === AVAILABILITY_GRID.endMinute &&
    mask.slotMinutes === AVAILABILITY_GRID.slotMinutes;
  return sameGrid ? readDays(mask.days) : null;
}

export async function loadFreeConfirmPage(
  db: Firestore,
  uid: string,
  termId: string,
  intakeId: string,
  now: Date,
  caller: SessionUser | null = null,
): Promise<FreeConfirmPage> {
  if (!isIdPart(uid)) return MISSING;
  const loaded = await loadApplyContext(db, readerOf(db), termId, intakeId, now, { withSets: false });
  if (!loaded.ok) return MISSING;
  const ctx = loaded.context;
  const runId = ctx.entry.runId && isId(ctx.entry.runId) ? ctx.entry.runId : null;

  const [appSnap, weekSnap, settingsSnap, runSnap, seatSnap, rowSnap, groupsSnap] = await Promise.all([
    db.collection(INTAKE_APPLICATIONS_COLLECTION).doc(intakeApplicationId(termId, intakeId, uid)).get(),
    db.collection(AVAILABILITY_COLLECTION).doc(availabilityId(uid)).get(),
    db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId)).get(),
    runId ? db.collection("courseRuns").doc(runId).get() : Promise.resolve(null),
    runId ? db.collection("courseEnrolments").doc(courseEnrolmentId(runId, uid)).get() : Promise.resolve(null),
    runId ? db.collection("courseApplications").doc(courseApplicationId(runId, uid)).get() : Promise.resolve(null),
    runId ? db.collection("courseGroups").where("runId", "==", runId).get() : Promise.resolve(null),
  ]);

  // A run that is gone, or being destroyed, holds nobody's place and has no groups.
  const runData = read(runSnap);
  const run = runData && runData.destroying !== true && runId ? normalizeCourseRun(runId, runData) : null;

  const stored = appSnap.exists ? normaliseIntakeApplication(appSnap.id, appSnap.data()) : null;
  const application = stored && stored.uid === uid && stored.termId === termId && stored.intakeId === intakeId ? stored : null;

  const seatData = run ? read(seatSnap) : null;
  const seatDoc = seatData && seatSnap ? normalizeCourseEnrolment(seatSnap.id, seatData) : null;
  const learnerSeat = seatDoc && seatDoc.uid === uid && seatDoc.runId === runId && seatDoc.role === "learner" ? seatDoc : null;
  const seat: PlacingSeat | null = learnerSeat ? { status: learnerSeat.status, groupId: learnerSeat.groupId } : null;

  const groups = run && groupsSnap
    ? groupsSnap.docs.map((doc) => normalizeCourseGroup(doc.id, doc.data() ?? {})).filter((group) => !group.archived && group.runId === runId)
    : [];
  const live = new Set(groups.map((group) => group.id));

  const rowData = run ? read(rowSnap) : null;
  const row = rowData && rowSnap ? normalizeCourseApplication(rowSnap.id, rowData) : null;
  const acceptedRow =
    row !== null &&
    row.runId === runId &&
    row.uid === uid &&
    row.status === "accepted" &&
    (row.fromForm === null || (row.fromForm.roundId === termId && row.fromForm.programmeId === intakeId));

  const hold = placingHoldOf(application, seat, (id) => live.has(id), acceptedRow);
  // No place: a facilitator's standing on the run that has not ended, asked of the caller's own session, opens it.
  const facilitating =
    hold === null && run && runId && caller !== null && caller.uid === uid ? await readStanding(db, runId, caller.uid) : null;
  const standing =
    facilitating !== null && standingHolds(facilitating) && caller !== null && isNamedWithStanding(caller, "courseFacilitating.uid", facilitating.uid)
      ? facilitating
      : null;
  if (hold === null && standing === null) return MISSING;

  // In a group they have been told about: the page names no day to be placed by.
  const inAGroup =
    learnerSeat !== null && (learnerSeat.status === "active" || learnerSeat.status === "completed") && learnerSeat.groupId !== null && placementIsTold(learnerSeat);
  const today = londonDateKey(now);
  const result = application?.result ?? null;
  const sentPlace = result !== null && (result.outcome === "accept" || result.outcome === "invitation") ? result : null;
  // A facilitator with no place is placed in no group by a day: nothing is said of one.
  const placeBy = inAGroup || hold === null ? null : placeByDay(sentPlace, run?.groupsGoOutOn ?? null, today);

  const record = normaliseAvailability(read(weekSnap));
  // A facilitator's confirmation counts by the standing's own rule (by hand, since they were added; otherwise any they
  // hold); a place's from when it was sent.
  const confirmedAt =
    hold === null && standing ? confirmedForStanding(standing, record) : usualConfirmedSince(record, sentPlace?.sentAt ?? null);

  const settings = normaliseIntakeSettings(settingsSnap.id, read(settingsSnap) ?? {});
  const length = lengthFromGroups(groups.map((group) => ({ id: group.id, name: group.name, session: group.session })));

  return {
    state: "page",
    courseName: ctx.entry.name,
    term: ctx.term.round.label,
    shownCrest: ctx.view.crest,
    session: { minutes: length.kind === "groups" ? length.minutes : null, mode: settings.sessionsMode },
    usual: usualWeekOnFile(read(weekSnap)),
    campuses: { mainCampus: record.mainCampus, weekdayCampuses: record.weekdayCampuses, weekendCampuses: record.weekendCampuses },
    applicationWeek: sentWeek(application?.sharedSnapshot?.availability),
    placeBy,
    confirmedOn: confirmedAt ? londonDayLabel(new Date(confirmedAt)) : null,
  };
}
