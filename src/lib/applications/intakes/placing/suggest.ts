import "server-only";
import { createHash } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { freeGroupName, placementOrder } from "@/lib/applications/arrange/changes";
import { planByCampus, type CampusPlan } from "@/lib/applications/arrange/campusPlan";
import { own } from "@/lib/applications/keys";
import { notMovedWords } from "@/features/applications/groups/peopleInGroupsWords";
import { nextGroupName } from "@/lib/courses/groupTimes/rules";
import { startGroup, type StartDoors, type StartWanted } from "@/lib/courses/groupTimes/start";
import type { SessionUser } from "@/lib/firebase/session";
import { INTAKE_APPLICATIONS_COLLECTION, INTAKE_SETTINGS_COLLECTION, intakeApplicationId, intakeSettingsId, isIdPart } from "../collections";
import { normaliseIntakeApplication } from "../apply/normalise";
import { normaliseIntakeSettings } from "../normalise";
import { readPlacingWeeks, type PlacingReading } from "../whenFree/read";
import { ASK_REFUSAL } from "../whenFree/words";
import { elsewhereTestIsCurrent } from "./elsewhereTest";
import { heldBackOf } from "./heldBack";
import { readOtherPlaces } from "./load";
import { placingBoardOf, type PlacingBoardView } from "./model";
import { openOffersByGroup } from "./size";
import { askBeforeStart } from "./slotLoad";
import { PLACING_DIDNT_FINISH, SUGGESTION_CHANGED, usedWords } from "./suggestWords";
import { suggestViewOf, type SuggestView } from "./suggestView";

/**
 * SUGGEST GROUPS ON AN INTAKE'S PLACING BOARD, ON THE SERVER: the suggestion
 * the dialog shows, and "Use these groups".
 *
 * ## Who may, decided before anybody is read
 *
 * The placing reader's own gate (`readPlacingWeeks`), the board's: an admin,
 * or the intake's lead. A reviewer is answered `not-yours`; everybody else, a
 * view-as session and a combined form's programme `none`.
 *
 * ## What is read
 *
 * What the board reads (`./load.ts`), each by id or the reader's one
 * equality on `runId`: the placing reader's answer, the intake's settings
 * (who is held back, whether the ask about another campus is tested), the
 * people's groups on the term's other courses (`readOtherPlaces`), and the
 * offers naming a group not answered yet (`openOffersByGroup`, the one count
 * of them). The board is worked out from it by the board's own function
 * (`placingBoardOf`), so every count and size the suggestion sets a group
 * against, and who is placed or held back, is the board's; the campus plan
 * (`src/lib/applications/arrange/campusPlan.ts`) is worked out over it.
 * Nothing is written by a read, and what leaves is the dialog's words
 * (`./suggestView.ts`) and the plan's fingerprint.
 *
 * ## "Use these groups"
 *
 * Read again, and the plan worked out again: when its fingerprint is not the
 * one the dialog showed, nothing is done and the new one is answered, to be
 * drawn again. Otherwise, in order: each new group through the one
 * make-a-group function (`startGroup`), after the board's own questions
 * about its people (`askBeforeStart`), with its campus, no room and no
 * facilitator, and the course's group size; then everybody going into one of
 * the run's groups, in one request to the run's allocate route, in
 * `placementOrder`, through the doors the caller hands in (the routes
 * themselves, with the caller's session, so each asks its own gate again).
 * Each refusal is said by name. NOBODY IS EMAILED by any of it.
 */

export type SuggestRead =
  | { status: "ok"; view: SuggestView; plan: CampusPlan; runId: string; reading: PlacingReading; board: PlacingBoardView }
  | { status: "none" }
  | { status: "not-yours" };

/** The offers naming a group and not answered yet, by group: the board's own read, counted by `openOffersByGroup`. */
async function readOpenOffers(db: Firestore, reading: PlacingReading): Promise<Map<string, number>> {
  const uids = reading.offered.map((person) => person.uid).filter((uid) => isIdPart(uid));
  if (uids.length === 0) return new Map();
  const snaps = await db.getAll(...uids.map((uid) => db.collection(INTAKE_APPLICATIONS_COLLECTION).doc(intakeApplicationId(reading.termId, reading.intakeId, uid))));
  return openOffersByGroup(snaps.filter((snap) => snap.exists).flatMap((snap) => normaliseIntakeApplication(snap.id, snap.data()) ?? []));
}

/**
 * THE PLAN'S FINGERPRINT: every group it puts anybody in (the run's by id,
 * a new one by its campus, time, length and name), with its count, offers
 * and size as the plan read them, and who goes in. Two plans with the same
 * fingerprint place the same people in the same groups.
 */
export function printOf(plan: CampusPlan): string {
  const decided = plan.groups
    .filter((group) => group.adds.length > 0)
    .map((group) => [
      group.id ?? ["new", group.campus, group.session.weekday, group.session.startTimeLocal, group.session.durationMinutes, group.name],
      group.count,
      group.offers,
      group.size,
      group.adds.map((seat) => seat.uid).sort(),
    ]);
  return createHash("sha256").update(JSON.stringify(decided)).digest("hex");
}

export async function readSuggestedGroups(db: Firestore, actor: SessionUser | null, termId: string, intakeId: string, now: Date = new Date()): Promise<SuggestRead> {
  const read = await readPlacingWeeks(db, actor, termId, intakeId, now);
  if (read.status !== "ok") return read;
  const { reading } = read;
  if (!reading.run) return { status: "none" };

  const [settingsSnap, otherPlaces, openOffers] = await Promise.all([
    db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(reading.termId, reading.intakeId)).get(),
    readOtherPlaces(db, reading),
    readOpenOffers(db, reading),
  ]);
  const settingsData = settingsSnap.exists ? settingsSnap.data() : undefined;
  const settings = normaliseIntakeSettings(settingsSnap.id, settingsData ?? {});
  const board = placingBoardOf({
    roundId: reading.termId,
    programmeId: reading.intakeId,
    runId: reading.run.id,
    choice: "all",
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
  });

  const groupOf = (uid: string) => own(board.people, uid)?.groupId ?? null;
  const plan = planByCampus({
    groups: reading.groups.flatMap((group) => {
      const shown = own(board.groups, group.id);
      if (!shown) return [];
      return [{
        id: group.id,
        name: group.name,
        session: group.session,
        campus: group.campus,
        count: shown.count,
        size: shown.size,
        offers: openOffers.get(group.id) ?? 0,
        memberUids: reading.people.filter((person) => groupOf(person.uid) === group.id).map((person) => person.uid),
      }];
    }),
    people: reading.people.map((person) => ({
      uid: person.uid,
      name: person.name,
      week: person.week,
      campuses: person.campuses,
      groupId: groupOf(person.uid),
      heldBack: own(board.people, person.uid)?.heldBack === true,
      otherSessions: (otherPlaces.get(person.uid) ?? []).flatMap((other) => other.sessions),
    })),
    grid: reading.grid,
    minutes: board.start.minutes,
    newSize: board.start.places,
    names: (taken) => nextGroupName(taken) || freeGroupName(taken),
  });
  const shown = suggestViewOf({
    plan,
    people: reading.people.map((person) => ({
      uid: person.uid,
      name: person.name,
      campuses: person.campuses,
      week: person.week,
      placed: groupOf(person.uid) !== null,
      heldBack: own(board.people, person.uid)?.heldBack === true,
    })),
    groups: reading.groups.map((group) => ({ id: group.id, name: group.name, room: group.room, campus: group.campus })),
    grid: reading.grid,
    askTested: board.askElsewhereTested,
  });
  return { status: "ok", view: { ...shown, print: printOf(plan) }, plan, runId: reading.run.id, reading, board };
}

export type UseOutcome =
  | { ok: true; lines: string[] }
  | { ok: false; status: 403 | 404; error: string }
  /** The plan changed since it was shown: nothing was done, and this is the plan now. */
  | { ok: false; status: 409; error: string; suggestion: SuggestView };

const isOk = (status: number) => status >= 200 && status < 300;
const errorOf = (body: Record<string, unknown>): string | null => (typeof body.error === "string" && body.error.trim() ? body.error : null);

/** The allocate route's `rejected`, read field by field: a uid and a reason each, and its sentence when it gave one. */
function refusedOf(body: Record<string, unknown>): { uid: string; reason: string; words?: string }[] {
  const raw = Array.isArray(body.rejected) ? body.rejected : [];
  return raw.flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const { uid, reason, words } = entry as { uid?: unknown; reason?: unknown; words?: unknown };
    if (typeof uid !== "string" || typeof reason !== "string") return [];
    return [typeof words === "string" && words ? { uid, reason, words } : { uid, reason }];
  });
}

export async function placeSuggestedGroups(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  /** The fingerprint of the plan the dialog showed. */
  print: string,
  doors: StartDoors,
  now: Date = new Date(),
): Promise<UseOutcome> {
  const read = await readSuggestedGroups(db, actor, termId, intakeId, now);
  if (read.status === "not-yours") return { ok: false, status: 403, error: ASK_REFUSAL.notYours };
  if (read.status === "none") return { ok: false, status: 404, error: ASK_REFUSAL.notHere };
  if (read.view.print !== print) return { ok: false, status: 409, error: SUGGESTION_CHANGED, suggestion: read.view };

  const { plan, runId, reading } = read;
  const nameOf = (uid: string) => reading.people.find((person) => person.uid === uid)?.name ?? "";
  const lines: string[] = [];
  let placed = reading.people.filter((person) => own(read.board.people, person.uid)?.groupId != null).length;

  // The new groups first, each through the one make-a-group function, after the board's own questions.
  for (const group of plan.groups.filter((each) => each.id === null && each.adds.length > 0)) {
    const wanted: StartWanted = {
      name: group.name,
      slot: { weekday: group.session.weekday, startTimeLocal: group.session.startTimeLocal },
      minutes: group.session.durationMinutes,
      places: null,
      campus: group.campus,
      room: "",
      facilitatorUid: null,
      place: group.adds.map((seat) => seat.uid),
    };
    // The plan never seats anybody where a warning holds (a campus they said they cannot get to, two groups at once), so none was shown.
    const asked = await askBeforeStart(db, actor, { termId: reading.termId, intakeId: reading.intakeId }, runId, wanted, new Map(), now);
    if (asked.kind === "refused") {
      lines.push(asked.error);
      continue;
    }
    if (asked.kind === "ask") {
      lines.push(asked.question);
      continue;
    }
    const made = await startGroup(db, runId, wanted, doors, asked);
    if (!made.ok) {
      lines.push(made.error);
      continue;
    }
    lines.push(made.message);
    if (made.placing) {
      placed += made.placing.placed.length;
      for (const refused of made.placing.refused) lines.push(notMovedWords(nameOf(refused.uid), group.name, refused.reason, refused.words));
      if (made.placing.error) lines.push(made.placing.error);
      if (made.placing.unsure) lines.push(PLACING_DIDNT_FINISH);
    }
  }

  // Then everybody going into one of the run's groups, in one request, in the order a seat a move frees is free first.
  const groupName = new Map(plan.groups.map((group) => [group.key, group.name] as const));
  const places = placementOrder(
    plan.groups.filter((group) => group.id !== null).flatMap((group) => group.adds.map((seat) => ({ uid: seat.uid, from: null, to: group.key }))),
  );
  if (places.length > 0) {
    try {
      const answer = await doors.place(runId, places.map((place) => ({ uid: place.uid, groupId: place.to as string })));
      if (isOk(answer.status)) {
        const refused = refusedOf(answer.body).filter((each) => places.some((place) => place.uid === each.uid));
        for (const each of refused) {
          const to = places.find((place) => place.uid === each.uid)?.to ?? "";
          lines.push(notMovedWords(nameOf(each.uid), groupName.get(to) ?? "", each.reason, each.words));
        }
        placed += places.length - refused.length;
      } else if (answer.status >= 500) {
        lines.push(PLACING_DIDNT_FINISH);
      } else {
        lines.push(errorOf(answer.body) ?? PLACING_DIDNT_FINISH);
      }
    } catch (err) {
      console.error("[suggest groups] the people may not all be placed", runId, err);
      lines.push(PLACING_DIDNT_FINISH);
    }
  }

  lines.push(usedWords(placed, reading.people.length));
  return { ok: true, lines };
}
