import "server-only";
import type { DocumentReference, DocumentSnapshot, Firestore } from "firebase-admin/firestore";
import type { SessionSlot } from "@/lib/admissions/availability";
import { own } from "@/lib/applications/keys";
import { isId } from "@/lib/applications/normalise";
import { loadTermForHub } from "@/lib/applications/repo";
import { londonDateKey } from "@/lib/courses/weekPlan";
import type { SessionUser } from "@/lib/firebase/session";
import { courseEnrolmentId, enrolmentHasLeft, normalizeCourseEnrolment } from "@/lib/firestore/courseEnrolments";
import { normalizeCourseGroup } from "@/lib/firestore/courseGroups";
import { INTAKE_APPLICATIONS_COLLECTION, INTAKE_SETTINGS_COLLECTION, intakeApplicationId, intakeSettingsId, isIdPart } from "../collections";
import { normaliseIntakeApplication } from "../apply/normalise";
import { normaliseIntakeSettings } from "../normalise";
import type { CampusChoice } from "../whenFree/counts";
import { readPlacingWeeks, type PlacingPersonRead, type PlacingReading } from "../whenFree/read";
import { elsewhereTestIsCurrent } from "./elsewhereTest";
import { heldBackOf } from "./heldBack";
import { placingBoardOf, type PlacingBoardView } from "./model";
import { openOffersByGroup } from "./size";

/**
 * AN INTAKE'S PLACING BOARD, READ ON THE SERVER: the board the Groups tab
 * draws for an intake of a per-course term, worked out from what is read
 * here (`./model.ts`) and handed to the page as counts, names and words.
 *
 * ## Who may have it, decided before anybody is read
 *
 * The placing reader's own gate (`readPlacingWeeks`): an admin, or the lead
 * of THIS intake while they meet the lead's bar. A reviewer is answered
 * `not-yours`, which the page turns into "only the lead and admins";
 * everybody else, a view-as session and a combined form's programme `none`,
 * as for a course that is not there. That is the Groups tab's answer today.
 *
 * ## What is read
 *
 *  - the placing reader's answer: the run's groups that still meet (with
 *    their rooms and their own places), the people holding a place with the
 *    one reading of each week and their campuses, the facilitators, and the
 *    offers not yet answered;
 *  - the intake's settings, by id: who is held back (`./heldBack.ts`) and
 *    whether "Ask if they can get elsewhere" has been tested;
 *  - for SAYING WHETHER TWO GROUPS MEET AT ONCE, and nothing else: the term,
 *    by id, for its other courses' runs; each person's seat on each of those
 *    runs, by id; and each group such a seat names, by id. Of another
 *    course, the board is handed only its name and which groups here would
 *    meet at the same time.
 *
 * Every read is by id, or the reader's one equality on `runId`: no query
 * here needs a declared index. Nothing is written.
 */

export type PlacingBoardOutcome =
  | { status: "ok"; view: PlacingBoardView }
  /** No such intake, no run named, a combined form, no role on it, or a view-as session. */
  | { status: "none" }
  /** A role on the intake that is neither an admin's nor its lead's. */
  | { status: "not-yours" };

/** These documents, by id, in one read; an empty list reads nothing. Each read back by its own id. */
async function byIds(db: Firestore, refs: DocumentReference[]): Promise<Map<string, DocumentSnapshot>> {
  const out = new Map<string, DocumentSnapshot>();
  if (refs.length === 0) return out;
  const snaps: DocumentSnapshot[] = await db.getAll(...refs);
  for (const snap of snaps) out.set(snap.ref.path, snap);
  return out;
}

/**
 * Each person's groups on the term's other courses: for each course with a
 * run, their seat there by id, and the group it names by id, while the seat
 * is a learner's still on the run and the group still meets.
 */
export async function readOtherPlaces(
  db: Firestore,
  reading: Pick<PlacingReading, "termId" | "intakeId" | "people">,
): Promise<Map<string, { courseName: string; sessions: SessionSlot[] }[]>> {
  const out = new Map<string, { courseName: string; sessions: SessionSlot[] }[]>();
  const term = await loadTermForHub(db, reading.termId);
  if (!term) return out;
  const others = term.programmeIds
    .filter((id) => id !== reading.intakeId)
    .map((id) => own(term.programmes, id))
    .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry && entry.runId && isId(entry.runId)))
    .map((entry) => ({ runId: entry.runId as string, courseName: entry.shortName.trim() || entry.name.trim() }));
  const uids = reading.people.map((person) => person.uid).filter((uid) => isIdPart(uid));
  if (others.length === 0 || uids.length === 0) return out;

  const seatRefs = others.flatMap((other) => uids.map((uid) => db.collection("courseEnrolments").doc(courseEnrolmentId(other.runId, uid))));
  const seats = await byIds(db, seatRefs);
  const wanted: { uid: string; courseName: string; runId: string; groupId: string }[] = [];
  for (const other of others) {
    for (const uid of uids) {
      const snap = seats.get(`courseEnrolments/${courseEnrolmentId(other.runId, uid)}`);
      if (!snap?.exists) continue;
      const seat = normalizeCourseEnrolment(snap.id, snap.data() ?? {});
      if (seat.runId !== other.runId || seat.uid !== uid || seat.role !== "learner" || enrolmentHasLeft(seat.status) || !seat.groupId) continue;
      if (seat.groupId.includes("/")) continue;
      wanted.push({ uid, courseName: other.courseName, runId: other.runId, groupId: seat.groupId });
    }
  }
  const groups = await byIds(db, [...new Set(wanted.map((each) => each.groupId))].map((id) => db.collection("courseGroups").doc(id)));
  for (const each of wanted) {
    const snap = groups.get(`courseGroups/${each.groupId}`);
    if (!snap?.exists) continue;
    const group = normalizeCourseGroup(snap.id, snap.data() ?? {});
    if (group.runId !== each.runId || group.archived) continue;
    const session: SessionSlot = { weekday: group.session.weekday, startTimeLocal: group.session.startTimeLocal, durationMinutes: group.session.durationMinutes };
    const list = out.get(each.uid) ?? [];
    const known = list.find((entry) => entry.courseName === each.courseName);
    if (known) known.sessions.push(session);
    else list.push({ courseName: each.courseName, sessions: [session] });
    out.set(each.uid, list);
  }
  return out;
}

/**
 * The offers that name a group and are not answered yet, by group (`openOffersByGroup`, the one function that counts
 * them): read from the applications of the people offered a place and not answered, by id in one read. Each is one of
 * its group's places taken on the board, never one of its people. The seat wins: somebody staff seated in another group
 * before they answered holds that seat on the board, and no place in the group their offer named.
 */
async function readOpenOffers(db: Firestore, reading: PlacingReading): Promise<Map<string, number>> {
  const uids = reading.offered.map((person) => person.uid).filter((uid) => isIdPart(uid));
  if (uids.length === 0) return new Map();
  const snaps = await db.getAll(...uids.map((uid) => db.collection(INTAKE_APPLICATIONS_COLLECTION).doc(intakeApplicationId(reading.termId, reading.intakeId, uid))));
  const seatedIn = new Map(reading.people.flatMap((person) => (person.group ? [[person.uid, person.group.id] as const] : [])));
  return openOffersByGroup(snaps.filter((snap) => snap.exists).flatMap((snap) => normaliseIntakeApplication(snap.id, snap.data()) ?? []), seatedIn);
}

export async function loadPlacingBoard(
  db: Firestore,
  actor: SessionUser | null,
  termId: string,
  intakeId: string,
  choice: CampusChoice,
  now: Date = new Date(),
  /** Somebody not holding a place yet, drawn as the board would draw them once they do (a place being given by hand). */
  adding: PlacingPersonRead | null = null,
): Promise<PlacingBoardOutcome> {
  const read = await readPlacingWeeks(db, actor, termId, intakeId, now);
  if (read.status !== "ok") return read;
  const reading =
    adding && !read.reading.people.some((person) => person.uid === adding.uid) ? { ...read.reading, people: [...read.reading.people, adding] } : read.reading;
  if (!reading.run) return { status: "none" };
  const { view } = await placingBoardFrom(db, reading, reading.run.id, choice, now);
  return { status: "ok", view };
}

/**
 * THE BOARD, from the placing reader's answer (already through its gate): the
 * intake's settings, the people's groups on the term's other courses and the
 * open offers are read here, each by id, and the board is worked out by
 * `placingBoardOf`. The one read behind the board and behind Suggest groups
 * (`./suggest.ts`), so a suggestion sets each group against exactly the
 * places the board shows; the open offers and other places come back with it
 * for the suggestion's plan.
 */
export async function placingBoardFrom(
  db: Firestore,
  reading: PlacingReading,
  runId: string,
  choice: CampusChoice,
  now: Date,
): Promise<{ view: PlacingBoardView; openOffers: Map<string, number>; otherPlaces: Map<string, { courseName: string; sessions: SessionSlot[] }[]> }> {
  const [settingsSnap, otherPlaces, openOffers] = await Promise.all([
    db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(reading.termId, reading.intakeId)).get(),
    readOtherPlaces(db, reading),
    readOpenOffers(db, reading),
  ]);
  const settingsData = settingsSnap.exists ? settingsSnap.data() : undefined;
  const settings = normaliseIntakeSettings(settingsSnap.id, settingsData ?? {});

  const view = placingBoardOf({
    roundId: reading.termId,
    programmeId: reading.intakeId,
    runId,
    choice,
    kind: reading.kind,
    grid: reading.grid,
    peoplePerGroup: reading.peoplePerGroup,
    groups: reading.groups,
    people: reading.people.map((person) => ({
      uid: person.uid,
      name: person.name,
      status: person.status,
      group: person.group ? { id: person.group.id, name: person.group.name, told: person.group.told } : null,
      week: person.week,
      campuses: person.campuses,
      confirmedAt: person.confirmedAt,
      offerUnanswered: person.offerUnanswered,
      place: person.place,
    })),
    facilitators: reading.facilitators,
    offered: reading.offered,
    openOffers,
    heldBack: new Set(heldBackOf(settingsData?.heldBack).keys()),
    otherPlaces,
    askElsewhereTested: settingsSnap.exists && elsewhereTestIsCurrent(settings),
    // The day the last press asked people to answer about their group by, while it is still to come: the dialog opens with it.
    groupReplyBy: settings.groupReplyBy !== null && settings.groupReplyBy >= londonDateKey(now) ? settings.groupReplyBy : null,
  });
  return { view, openOffers, otherPlaces };
}
