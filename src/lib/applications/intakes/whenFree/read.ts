import "server-only";
import type { DocumentSnapshot, Firestore } from "firebase-admin/firestore";
import type { AvailabilityGrid, SessionSlot } from "@/lib/admissions/availability";
import { opensProgrammeGroups, roleOnProgramme } from "@/lib/applications/access";
import { AVAILABILITY_GRID, normaliseAvailability, usualConfirmedSince, type AvailabilityRecord } from "@/lib/applications/availability/model";
import type { PaintedWeek } from "@/lib/applications/handover/paintedWeek";
import { placingWeekOf } from "@/lib/applications/handover/paintedWeekOfAvailability";
import { RUNS_COLLECTION, readRun } from "@/lib/applications/handover/run";
import { own } from "@/lib/applications/keys";
import type { ProgrammeKind } from "@/lib/applications/model";
import { isId } from "@/lib/applications/normalise";
import { loadTermForHub } from "@/lib/applications/repo";
import { campusAnswerOf, type CampusAnswer, type GroupCampus } from "@/lib/courses/campus";
import { londonDateKey } from "@/lib/courses/weekPlan";
import { availabilityNeeded, standingHolds } from "@/lib/courses/facilitating/standing";
import { readStandingsOfRun } from "@/lib/courses/facilitating/standingStore";
import { holdsStanding } from "@/lib/firebase/eligibility";
import { getImpersonator, markerIsLive } from "@/lib/firebase/impersonation";
import type { SessionUser } from "@/lib/firebase/session";
import { compareGroupsByMeeting, normalizeCourseGroup } from "@/lib/firestore/courseGroups";
import type { IntakeApplicationDoc } from "../apply/model";
import { normaliseIntakeApplication } from "../apply/normalise";
import { placeByDay } from "../apply/offerDays";
import {
  AVAILABILITY_COLLECTION,
  INTAKE_APPLICATIONS_COLLECTION,
  INTAKE_SETTINGS_COLLECTION,
  availabilityId,
  intakeApplicationId,
  intakeSettingsId,
  isIdPart,
} from "../collections";
import { loadEverybodyOnIntake } from "../everybody/load";
import { FALLBACK_NAME, accountFactOf, intakeSentPlace, nameSeenBy } from "../everybody/model";
import type { SessionsMode } from "../model";
import type { SendPlace } from "../placing/sendFacts";
import { isPerCourseReading, normaliseIntakeSettings } from "../normalise";

/**
 * THE ONE STAFF READER OF WHEN PEOPLE ON AN INTAKE ARE FREE, AND WHERE THEY
 * CAN GET TO: for each person holding a place on one course of a per-course
 * term, the week placing reads and their three campus answers, as one
 * reading; and, beside them, the same of the people who facilitate one of the
 * run's groups that still meet.
 *
 * ## Who may have it, decided before anybody is read
 *
 * An admin, or the lead of THIS intake while they meet the lead's bar
 * (`roleOnProgramme`, `opensProgrammeGroups`: the Groups tab's own gate),
 * asked of the term's own document. Nobody else: the run's track leads are
 * NOT given it (the privacy policy names "the admins and the course’s lead
 * who place people"), and neither is a reviewer (answered `not-yours`, which
 * the page turns into "only the lead and admins"), a facilitator, a member,
 * the lead of the term's other course or anybody signed out (each answered
 * `none`, as for a course that is not there). A view-as session is answered
 * `none` before the term is read, whoever it views as: its session IS the
 * member viewed. A combined form's programme is `none` too: this is for an
 * intake alone. No answer says whether anybody has a week.
 *
 * ## Who is in it
 *
 * The people holding a place FOR PLACING: on the intake's Everybody list
 * (`loadEverybodyOnIntake`, whose own gate is this one) as `coming` or
 * `placed`. An offer not yet answered is not here, nor anybody whose place
 * has ended or finished, nor anybody whose place staff ended on their own
 * application (`placeEnded`: taken off the course, or recorded as having
 * left it), whatever the list says of them. Everything that counts or asks
 * the people coming reads them from here ("Ask N people" too), so that one
 * test keeps them out of all of it. The facilitators are the list's
 * facilitators: the people named on a group of the run that still meets,
 * with whether they still meet the bar they were named behind; and, beside
 * them, everybody with a standing as a facilitator on the run (the
 * facilitator role, not ended) whom no such group
 * names yet, however the standing was made, named as this reader names
 * anybody, with whether their account still meets the standing's bar. Each
 * facilitator whose by-hand standing reads Availability needed carries
 * `availabilityNeeded`, the very question the routes that name a facilitator
 * ask (`allNeedingAvailability`), so the new-group dialog can show them and
 * not offer them.
 *
 * ## What is read of each, by id
 *
 *  - their saved week (`availability/{uid}`): the USUAL week, never a week's
 *    own change (`placingWeekOf`), their three campus answers, and the mark
 *    that the usual week is right;
 *  - for a person holding a place, their own application on this intake: when
 *    their place was sent (the offer's or the invitation's send), the day
 *    their own page names as the day they will be placed by, whether an offer
 *    they were sent is still unanswered (staff can seat somebody before they
 *    answer), and, only when they have no saved week at all, the week and
 *    campuses they sent with it.
 *
 *  - for a facilitator with a standing and no group, their account (their
 *    name for this reader, and whether it still stands).
 *
 * The reads by id are one read each (`getAll`), bounded by how many people
 * there are; the run's groups and its standings are one equality on `runId`
 * each. No query here needs a declared index.
 *
 * ## What leaves it
 *
 * The answer is for the server alone: each week is a predicate (`PaintedWeek`,
 * the one reading every screen asks), never a mask or a marked range, and the
 * screens built on it hand a browser counts and words only
 * (`./counts.ts`, `./view.ts`). Nothing here writes.
 */

/** A group of the run that still meets, as placing reads it. */
export type PlacingGroupRead = {
  id: string;
  name: string;
  /** Its weekly time: a London weekday (0 is Sunday), a London wall clock and a length. */
  session: SessionSlot;
  campus: GroupCampus | null;
  facilitatorUids: string[];
  /** Where in its campus it meets (`session.location`), or "" for no room yet. */
  room: string;
  /** Its own number of places (`capacity`), or null while not set: read through `groupSizeOf` (`../placing/size.ts`). */
  capacity: number | null;
};

/** Somebody holding a place for placing, with what placing reads of them. */
export type PlacingPersonRead = {
  uid: string;
  /** Their name as this reader may see it. */
  name: string;
  /** `coming`: said yes, in no group yet; `placed`: in one of the run's groups that still meets. */
  status: "coming" | "placed";
  /** Their group, with whether Publish has told them, or null. */
  group: { id: string; name: string; told: boolean } | null;
  /** Their usual week, else the week sent with their application, else not on file. A predicate, never the week. */
  week: PaintedWeek;
  /** Their main campus and the two lists: from their saved week, else from what they sent. */
  campuses: CampusAnswer;
  /**
   * When they said their usual week is right, while that counts for this place
   * (`usualConfirmedSince`: the mark holds, was made after their place was
   * given, both lists are said, and the week has time marked), as an instant;
   * null otherwise.
   */
  confirmedAt: string | null;
  /**
   * The day they will be placed in a group by, from the one function their own
   * confirm page asks (`placeByDay`: their offer's promised day while it is to
   * come, else the run's day while that is); null with neither to come. Said
   * as the site says a day ("Tue 13 Jul").
   */
  placeBy: string | null;
  /** They were sent an offer of a place and have not answered it (staff may still have seated them). */
  offerUnanswered: boolean;
  /** How they came to hold their place, from the same application (`sendPlaceOf`): what the email telling them their group is chosen by. */
  place: SendPlace;
};

/**
 * HOW SOMEBODY CAME TO HOLD THEIR PLACE, from their own application on the
 * intake as this reader already reads it: a place given by hand (`via:
 * "hand"`), an offer (`result.outcome` "accept"), an invitation, or nothing on
 * file that says (a place no offer gave). `namedGroup`: the offer named the
 * group their seat is in (or they have no seat yet), so its yes told them it;
 * an offer that named another group than the one staff seated them in is
 * not, and Send groups asks them about theirs. `saidYes`: their answer was
 * yes ("coming" to an offer, "accepted" to an invitation).
 */
export function sendPlaceOf(
  application: Pick<IntakeApplicationDoc, "via" | "result" | "reply"> | null,
  /** The group their seat is in now, when it is known. */
  seatGroupId: string | null = null,
): SendPlace {
  const result = application?.result ?? null;
  const answer = application?.reply?.answer ?? null;
  if (!application || !result) return { via: "none", namedGroup: false, saidYes: false };
  if (application.via === "hand") return { via: "hand", namedGroup: false, saidYes: false };
  // An offer that named a group: its yes made and told their seat, so they are never asked about it by a group email.
  // The seat wins: seated by staff in ANOTHER group before they answered, they are asked about the group they are in.
  if (result.outcome === "accept") {
    const named = Boolean(result.group) && (seatGroupId === null || seatGroupId === result.group?.id);
    return { via: "offer", namedGroup: named, saidYes: answer === "coming" };
  }
  if (result.outcome === "invitation") return { via: "invitation", namedGroup: false, saidYes: answer === "accepted" };
  return { via: "none", namedGroup: false, saidYes: false };
}

/** Somebody who facilitates one of the run's groups that still meet, for a later screen's line about them. */
export type PlacingFacilitatorRead = {
  uid: string;
  name: string;
  /** The groups they facilitate, of those that still meet. */
  groupIds: string[];
  /** Whether they still meet the bar they were named behind. */
  standing: "holds" | "lapsed";
  /** Their usual week, or not on file. */
  week: PaintedWeek;
  campuses: CampusAnswer;
  /**
   * Present, and true, only for somebody added by hand who has not given
   * their main campus and confirmed their week since (`availabilityNeeded`):
   * they cannot be given a group yet. Absent for everybody else.
   */
  availabilityNeeded?: true;
};

export type PlacingReading = {
  termId: string;
  intakeId: string;
  /** "AGI Strategy". */
  courseName: string;
  kind: ProgrammeKind;
  reader: "admin" | "lead";
  /** The run the intake names, while it is on the site, with the day its groups go out. */
  run: { id: string; groupsGoOutOn: string | null } | null;
  sessionsMode: SessionsMode;
  /** How many people a group holds at most, or null while nobody has said. */
  peoplePerGroup: number | null;
  /** The geometry every week was painted on. */
  grid: AvailabilityGrid;
  /** The run's groups that still meet, in the order every tab lists them. */
  groups: PlacingGroupRead[];
  people: PlacingPersonRead[];
  facilitators: PlacingFacilitatorRead[];
  /** Sent an offer of a place and not answered it (the Everybody list's `offered`), by name: named on the placing board, never placed. */
  offered: { uid: string; name: string }[];
};

export type PlacingReadOutcome =
  | { status: "ok"; reading: PlacingReading }
  /** No such term or course on it, a combined form, no role on it, or a view-as session. */
  | { status: "none" }
  /** A role on the course that is neither an admin's nor its lead's. Only the term was read. */
  | { status: "not-yours" };

const NONE: PlacingReadOutcome = { status: "none" };

const NO_CAMPUSES: CampusAnswer = { mainCampus: null, weekdayCampuses: null, weekendCampuses: null };

/** Whether the session in hand is an admin viewing the site as somebody: its marker is live. */
async function viewingAs(actor: SessionUser | null): Promise<boolean> {
  return actor !== null && markerIsLive(await getImpersonator(), actor.uid);
}

/** These documents, by id, in one read; an empty list reads nothing. */
async function byIds(db: Firestore, collection: string, ids: readonly string[]): Promise<Map<string, DocumentSnapshot>> {
  const out = new Map<string, DocumentSnapshot>();
  if (ids.length === 0) return out;
  const snaps: DocumentSnapshot[] = await db.getAll(...ids.map((id) => db.collection(collection).doc(id)));
  for (const snap of snaps) out.set(snap.id, snap);
  return out;
}

const recordOf = (snap: DocumentSnapshot | undefined): AvailabilityRecord | null =>
  snap && snap.exists ? normaliseAvailability(snap.data()) : null;

const campusesOf = (record: AvailabilityRecord): CampusAnswer => ({
  mainCampus: record.mainCampus,
  weekdayCampuses: record.weekdayCampuses === null ? null : [...record.weekdayCampuses],
  weekendCampuses: record.weekendCampuses === null ? null : [...record.weekendCampuses],
});

/**
 * One person's week and campuses as this reader reads anybody holding a place
 * with nothing sent on file (a place given by hand): their saved week
 * (`availability/{uid}`, by id), else not on file. For working out what the
 * placing board would warn of a placement before they hold the place.
 */
export async function weekOfSomebody(db: Firestore, uid: string): Promise<Pick<PlacingPersonRead, "week" | "campuses">> {
  const record = isIdPart(uid) ? recordOf(await db.collection(AVAILABILITY_COLLECTION).doc(availabilityId(uid)).get()) : null;
  return { week: placingWeekOf(record, null), campuses: record ? campusesOf(record) : { ...NO_CAMPUSES } };
}

export async function readPlacingWeeks(
  db: Firestore,
  actor: SessionUser | null,
  termId: string,
  intakeId: string,
  now: Date = new Date(),
): Promise<PlacingReadOutcome> {
  if (!isId(termId) || !isId(intakeId) || !isIdPart(intakeId)) return NONE;
  if (!actor || !actor.uid) return NONE;
  if (await viewingAs(actor)) return NONE;

  // Who may, from the term's own document, before anything else is read.
  const form = await loadTermForHub(db, termId);
  if (!form || !isPerCourseReading(form)) return NONE;
  const programme = own(form.programmes, intakeId);
  if (!programme) return NONE;
  const role = roleOnProgramme(actor, form, intakeId);
  if (role === null) return NONE;
  if (!opensProgrammeGroups(role)) return { status: "not-yours" };

  // Who holds a place, by the list's own rule and its own gate (asked again there).
  const everybody = await loadEverybodyOnIntake(db, actor, termId, intakeId, now);
  if (everybody.status !== "ok") return everybody.status === "not-yours" ? { status: "not-yours" } : NONE;
  const view = everybody.view;

  const [runSnap, settingsSnap] = await Promise.all([
    programme.runId && isId(programme.runId) ? db.collection(RUNS_COLLECTION).doc(programme.runId).get() : Promise.resolve(null),
    db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId)).get(),
  ]);
  const runRead = runSnap && runSnap.exists ? readRun(runSnap.id, runSnap.data()) : null;
  const run = runRead && !runRead.destroying ? runRead.run : null;
  const settings = normaliseIntakeSettings(settingsSnap.id, settingsSnap.exists ? settingsSnap.data() : {});

  // The run's groups that still meet: one equality on one field, so no declared index.
  const groups: PlacingGroupRead[] = run
    ? (await db.collection("courseGroups").where("runId", "==", run.id).get()).docs
        .map((doc) => normalizeCourseGroup(doc.id, doc.data() ?? {}))
        .filter((group) => !group.archived && group.runId === run.id)
        .sort(compareGroupsByMeeting)
        .map((group) => ({
          id: group.id,
          name: group.name.trim() || "Untitled group",
          session: { weekday: group.session.weekday, startTimeLocal: group.session.startTimeLocal, durationMinutes: group.session.durationMinutes },
          campus: group.campus,
          facilitatorUids: [...group.facilitatorUids],
          room: group.session.location.trim(),
          capacity: group.capacity,
        }))
    : [];

  const holding: { uid: string; name: string; status: "coming" | "placed"; group: PlacingPersonRead["group"] }[] = [];
  const facilitating: { uid: string; name: string; groupIds: string[]; standing: "holds" | "lapsed" }[] = [];
  const offered: { uid: string; name: string }[] = [];
  for (const person of view.people) {
    for (const held of person.roles) {
      if (held.kind === "participant" && held.place.status === "offered") offered.push({ uid: person.uid, name: person.name });
      if (held.kind === "participant" && (held.place.status === "coming" || held.place.status === "placed")) {
        const group = held.place.status === "placed" ? held.place.group : null;
        holding.push({ uid: person.uid, name: person.name, status: held.place.status, group: group ? { id: group.id, name: group.name, told: group.told } : null });
      }
      if (held.kind === "facilitator" && held.groups.length > 0) {
        facilitating.push({ uid: person.uid, name: person.name, groupIds: held.groups.map((group) => group.id), standing: held.standing });
      }
    }
  }

  // Beside the groups' facilitators: the run's standings. Everybody holding
  // one as a facilitator whom no group that still meets names is listed too,
  // with no groups; each standing's Availability needed is asked of everybody
  // listed, as the routes that name a facilitator ask it.
  const standings = run ? (await readStandingsOfRun(db, run.id)).filter((each) => standingHolds(each) && isIdPart(each.uid)) : [];
  const standingOf = new Map(standings.map((each) => [each.uid, each] as const));
  const onAGroup = new Set(facilitating.map((person) => person.uid));
  const waiting = [...new Set(standings.filter((each) => each.role === "facilitator" && !onAGroup.has(each.uid)).map((each) => each.uid))];
  const waitingAccounts = await byIds(db, "users", waiting);
  for (const uid of waiting) {
    const snap = waitingAccounts.get(uid);
    const fact = snap && snap.exists ? accountFactOf(uid, (snap.data() ?? {}) as Record<string, unknown>) : undefined;
    facilitating.push({
      uid,
      name: nameSeenBy(actor, fact, FALLBACK_NAME),
      groupIds: [],
      standing: fact && holdsStanding(fact.standing, "courseFacilitating.uid") ? "holds" : "lapsed",
    });
  }

  const uids = [...new Set([...holding, ...facilitating].map((person) => person.uid).filter((uid) => isIdPart(uid)))];
  const [weeks, applications] = await Promise.all([
    byIds(db, AVAILABILITY_COLLECTION, uids.map((uid) => availabilityId(uid))),
    byIds(
      db,
      INTAKE_APPLICATIONS_COLLECTION,
      holding.filter((person) => isIdPart(person.uid)).map((person) => intakeApplicationId(termId, intakeId, person.uid)),
    ),
  ]);

  const today = londonDateKey(now);
  const people: PlacingPersonRead[] = holding.flatMap((person) => {
    const record = isIdPart(person.uid) ? recordOf(weeks.get(availabilityId(person.uid))) : null;
    const snap = isIdPart(person.uid) ? applications.get(intakeApplicationId(termId, intakeId, person.uid)) : undefined;
    const stored = snap && snap.exists ? normaliseIntakeApplication(snap.id, snap.data()) : null;
    const application = stored && stored.uid === person.uid && stored.termId === termId && stored.intakeId === intakeId ? stored : null;
    // A place staff ended is held by nobody for placing: not counted, not asked.
    if (application?.placeEnded) return [];
    const sentCopy = application?.sharedSnapshot ?? null;
    const result = application?.result ?? null;
    const sentPlace = result && (result.outcome === "accept" || result.outcome === "invitation") ? result : null;
    // When their place was given: the offer's or the invitation's send, where one is on record.
    const givenAt = sentPlace ? sentPlace.sentAt : null;
    const week = placingWeekOf(record, sentCopy?.availability ?? null);
    return [{
      uid: person.uid,
      name: person.name,
      status: person.status,
      group: person.group,
      week,
      campuses: record ? campusesOf(record) : sentCopy ? campusAnswerOf(sentCopy) : { ...NO_CAMPUSES },
      confirmedAt: record ? usualConfirmedSince(record, givenAt) : null,
      placeBy: placeByDay(sentPlace, run?.groupsGoOutOn ?? null, today),
      offerUnanswered: application !== null && intakeSentPlace(application)?.status === "offered",
      place: sendPlaceOf(application, person.group?.id ?? null),
    }];
  });

  const facilitators: PlacingFacilitatorRead[] = facilitating.map((person) => {
    const record = isIdPart(person.uid) ? recordOf(weeks.get(availabilityId(person.uid))) : null;
    const held = standingOf.get(person.uid);
    return {
      uid: person.uid,
      name: person.name,
      groupIds: person.groupIds,
      standing: person.standing,
      week: placingWeekOf(record, null),
      campuses: record ? campusesOf(record) : { ...NO_CAMPUSES },
      ...(held && availabilityNeeded(held, record) ? { availabilityNeeded: true as const } : {}),
    };
  });

  return {
    status: "ok",
    reading: {
      termId: form.round.id,
      intakeId: programme.id,
      courseName: programme.shortName.trim() || programme.name.trim(),
      kind: programme.kind,
      reader: role === "admin" ? "admin" : "lead",
      run: run ? { id: run.id, groupsGoOutOn: run.groupsGoOutOn } : null,
      sessionsMode: settings.sessionsMode,
      peoplePerGroup: settings.peoplePerGroup,
      grid: { ...AVAILABILITY_GRID },
      groups,
      people,
      facilitators,
      offered,
    },
  };
}
