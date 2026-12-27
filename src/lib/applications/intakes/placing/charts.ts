import "server-only";
import type { DocumentSnapshot, Firestore } from "firebase-admin/firestore";
import { markedMinutes, markedRanges, type AvailabilityGrid, type AvailabilityMask } from "@/lib/admissions/availability";
import { AVAILABILITY_GRID, normaliseAvailability } from "@/lib/applications/availability/model";
import { LITTLE_MARKED_MINUTES } from "@/lib/applications/handover/paintedWeek";
import { hasSessionTime } from "@/lib/applications/handover/times";
import { weekChartOf, type WeekChartView } from "@/lib/courses/personPage/model";
import type { SessionUser } from "@/lib/firebase/session";
import { normaliseIntakeApplication } from "../apply/normalise";
import { AVAILABILITY_COLLECTION, INTAKE_APPLICATIONS_COLLECTION, availabilityId, intakeApplicationId, isIdPart } from "../collections";
import { readPlacingWeeks } from "../whenFree/read";

/**
 * THE CHART IN THE PLACING BOARD'S PANEL: for each person holding a place on
 * an intake, "When they’re free" drawn as the panel draws it (today's
 * board's chart, `weekChartOf`), with the run's groups outlined and whether
 * they can make each.
 *
 * THE ONE PLACE A WEEK OF THE BOARD LEAVES THE SERVER, and only as the chart's
 * blocks: read when somebody first opens a panel, never with the board
 * itself (whose loader hands a browser counts and words alone).
 *
 * WHO MAY: the placing reader's gate (`readPlacingWeeks`): an admin or the
 * intake's lead; a reviewer `not-yours`, everybody else and a view-as session
 * `none`. The weeks read are the ones placing reads, by id: the usual week on
 * the person's saved record, else the week sent with their application on
 * this intake (the reader's own rule, `placingWeekOf`), never a week's own
 * change. Nothing is written.
 */

export type PlacingChartsOutcome =
  | { status: "ok"; charts: Record<string, WeekChartView | null> }
  | { status: "none" }
  | { status: "not-yours" };

const byPath = (snaps: DocumentSnapshot[]) => new Map(snaps.map((snap) => [snap.ref.path, snap] as const));

export async function loadPlacingCharts(db: Firestore, actor: SessionUser | null, termId: string, intakeId: string, now: Date = new Date()): Promise<PlacingChartsOutcome> {
  const read = await readPlacingWeeks(db, actor, termId, intakeId, now);
  if (read.status !== "ok") return read;
  const { reading } = read;
  const uids = reading.people.map((person) => person.uid).filter((uid) => isIdPart(uid));
  const [records, applications] =
    uids.length === 0
      ? [new Map<string, DocumentSnapshot>(), new Map<string, DocumentSnapshot>()]
      : await Promise.all([
          db.getAll(...uids.map((uid) => db.collection(AVAILABILITY_COLLECTION).doc(availabilityId(uid)))).then(byPath),
          db.getAll(...uids.map((uid) => db.collection(INTAKE_APPLICATIONS_COLLECTION).doc(intakeApplicationId(reading.termId, reading.intakeId, uid)))).then(byPath),
        ]);

  const timed = reading.groups.filter((group) => hasSessionTime(group.session));
  const charts: Record<string, WeekChartView | null> = {};
  for (const person of reading.people) {
    if (!isIdPart(person.uid)) continue;
    const recordSnap = records.get(`${AVAILABILITY_COLLECTION}/${availabilityId(person.uid)}`);
    const record = recordSnap?.exists ? normaliseAvailability(recordSnap.data()) : null;
    let mask: AvailabilityMask | null = null;
    let grid: AvailabilityGrid = AVAILABILITY_GRID;
    if (record) {
      mask = record.usualWeek;
      grid = record.grid;
    } else {
      const appSnap = applications.get(`${INTAKE_APPLICATIONS_COLLECTION}/${intakeApplicationId(reading.termId, reading.intakeId, person.uid)}`);
      const application = appSnap?.exists ? normaliseIntakeApplication(appSnap.id, appSnap.data()) : null;
      mask = application && application.uid === person.uid ? (application.sharedSnapshot?.availability ?? null) : null;
    }
    if (!mask) {
      charts[person.uid] = null;
      continue;
    }
    const groups = timed.map((group) => ({
      id: group.id,
      name: group.name,
      session: group.session,
      fits: person.week.kind === "given" && person.week.covers(group.session),
      current: person.group?.id === group.id,
    }));
    charts[person.uid] = weekChartOf({
      grid,
      marked: markedRanges(mask, grid),
      fromFirstMark: markedMinutes(mask, grid) > 0 && markedMinutes(mask, grid) < LITTLE_MARKED_MINUTES,
      groups,
    });
  }
  return { status: "ok", charts };
}
