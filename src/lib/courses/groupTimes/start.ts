import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { takeStartCleared, type StartCleared } from "@/lib/applications/intakes/placing/slotLoad";
import { CHOOSE_A_CAMPUS, START_NOT_ASKED } from "@/lib/applications/intakes/placing/startWords";
import { isGroupCampus, type GroupCampus } from "@/lib/courses/campus";
import { couldBeFollowed } from "@/lib/courses/followable";
import { ROOM_REFUSAL } from "@/lib/courses/roomWords";
import { GROUP_FIELD_LIMITS } from "@/lib/firestore/courseGroups";
import { addGroupAt, type ActRefusal } from "./act";
import { parseNewGroup, type NewGroup } from "./rules";
import { REFUSAL } from "./words";

/**
 * START A GROUP: the one make-a-group function of an intake's placing board
 * ("Start the group"), for any caller that makes a group and puts people in
 * it (Suggest groups too). Three steps, each through the code that already
 * owns it, in this order:
 *
 *  1. THE GROUP, with its campus and its room in the same write
 *     (`addGroupAt`: `addGroup`'s document and every refusal of it, a name
 *     the run's live groups have, as many groups as a run holds, a length no
 *     new group may last, places a group may not have). A refusal here makes
 *     nothing and is the whole answer. A GROUP IS NEVER STARTED WITHOUT A
 *     CAMPUS: one of the four (Online is one), refused before anything is
 *     made when there is none.
 *  2. ITS FACILITATOR, when one is chosen, through the one writer of a
 *     group's facilitators (`POST /api/courses/groups/[groupId]/facilitators`,
 *     reached through `doors.facilitators`), with every check it makes: the
 *     account is an approved one, a row the application form wrote is the
 *     admins' and the naming programme lead's, somebody holding a place is
 *     placed in the group they facilitate and never moved out of another,
 *     and a history row names them. First, so a facilitator who holds a place
 *     sits in the group before anybody else is put in.
 *  3. THE PEOPLE TICKED, through the run's allocate route
 *     (`POST /api/courses/runs/[runId]/allocate`, reached through
 *     `doors.place`), by its own rules: only somebody it may place, a
 *     facilitator only into the group they facilitate, and on a run an intake
 *     names, never refused for the group's size.
 *
 * WHO MAY is the caller's to decide before anything here runs (an admin or
 * the intake's lead); each door asks its own gate again, with the same
 * session.
 *
 * NOBODY STARTS A GROUP WITHOUT THE QUESTIONS ASKED. The placing board's own
 * questions about the people (each holding a place and in no group, nobody
 * held back, every warning shown) are asked by `askBeforeStart`
 * (`src/lib/applications/intakes/placing/slotLoad.ts`), and this takes, as an
 * argument it requires, the value that answers when it found nothing to
 * refuse or ask (`StartCleared`). Only that module can make one; it is for
 * one run and one exact start, and taken once. Anything else is refused
 * before anything is made, so every caller (the start route, and any other
 * that makes groups) goes through the questions first.
 *
 * ONCE THE GROUP IS MADE IT STAYS MADE. A later step that fails or is refused
 * is reported, never undone: the answer says what was done and what was not,
 * and the board shows the group as it is. A step that THREW, or answered a
 * server's failure, may have written before it stopped: it is reported as
 * `unsure`, never as not done. NOBODY IS EMAILED by any step.
 */

export type StartWanted = NewGroup & {
  /** One of the four: a group is never started without a campus. */
  campus: GroupCampus;
  /** "" for no room yet. */
  room: string;
  /** The facilitator to set, or null for none. */
  facilitatorUid: string | null;
  /** The people to put in it, by uid, each once. */
  place: string[];
};

/** What a door answered: its status and its JSON body. */
export type DoorAnswer = { status: number; body: Record<string, unknown> };

/** The two writers a start goes through after the group is made. */
export type StartDoors = {
  facilitators: (groupId: string, uids: string[]) => Promise<DoorAnswer>;
  place: (runId: string, placements: { uid: string; groupId: string }[]) => Promise<DoorAnswer>;
};

/** One person the allocate route did not place, with its own reason and sentence. */
export type NotPlaced = { uid: string; reason: string; words?: string };

export type GroupStarted = {
  ok: true;
  groupId: string;
  groupName: string;
  /** The day and start, as the group route says them ("{day} at {time}"). */
  meets: string;
  /** "{group} is added. It meets on {meets}." */
  message: string;
  /** Null when no facilitator was asked for. `unsure`: the writer stopped part way, so it may be set. */
  facilitator: { uid: string; set: boolean; error: string | null; unsure: boolean } | null;
  /** Who was put in, who was not and why, or the route's sentence when it took nobody; null when nobody was ticked. `unsure`: the route stopped part way, so some may be in. */
  placing: { placed: string[]; refused: NotPlaced[]; error: string | null; unsure: boolean } | null;
};

/** The most people one start puts in: the allocate route's own most for one request. */
export const START_PLACES_MOST = 500;

/**
 * The body of "Start the group": `addGroup`'s (`{ name, weekday, start,
 * minutes, places }`, read by `parseNewGroup`) with `campus` (one of the four,
 * and required: "Choose Jubilee, University Park, Sutton Bonington or
 * Online." when there is none or it is not one of them), `room` (text up to the field's limit, "" for none; never anything
 * a reader could follow, as the room goes into the email that tells people
 * their group), `facilitatorUid` (or null) and `place` (uids). Missing room,
 * facilitator and people read as none.
 */
export function parseStartGroup(raw: unknown): { ok: true; value: StartWanted } | { ok: false; error: string } {
  const group = parseNewGroup(raw);
  if (!group.ok) return group;
  const body = raw as Record<string, unknown>;
  if (!isGroupCampus(body.campus)) return { ok: false, error: CHOOSE_A_CAMPUS };
  const campus: GroupCampus = body.campus;
  let room = "";
  if (body.room !== undefined) {
    if (typeof body.room !== "string") return { ok: false, error: ROOM_REFUSAL.notText };
    room = body.room.replace(/\s+/g, " ").trim();
    if (room.length > GROUP_FIELD_LIMITS.location) return { ok: false, error: ROOM_REFUSAL.tooLong };
    if (couldBeFollowed(room)) return { ok: false, error: ROOM_REFUSAL.roomLink };
  }
  const facilitator = body.facilitatorUid;
  if (!(facilitator === undefined || facilitator === null || (typeof facilitator === "string" && facilitator.length <= 128))) {
    return { ok: false, error: REFUSAL.body };
  }
  const place = body.place ?? [];
  if (!Array.isArray(place) || !place.every((uid) => typeof uid === "string" && uid.length > 0 && uid.length <= 128)) {
    return { ok: false, error: REFUSAL.body };
  }
  if (place.length > START_PLACES_MOST) return { ok: false, error: `At most ${START_PLACES_MOST} placements per request.` };
  return {
    ok: true,
    value: { ...group.value, campus, room, facilitatorUid: typeof facilitator === "string" && facilitator ? facilitator : null, place: [...new Set(place as string[])] },
  };
}

const ok = (status: number) => status >= 200 && status < 300;

/** A server's failure: the door may have written before it stopped. */
const failedPartWay = (status: number) => status >= 500;

const errorOf = (body: Record<string, unknown>): string | null => (typeof body.error === "string" && body.error.trim() ? body.error : null);

/** The allocate route's `rejected`, read field by field: a uid and a reason each, and its sentence when it gave one. */
function refusedOf(body: Record<string, unknown>): NotPlaced[] {
  const raw = Array.isArray(body.rejected) ? body.rejected : [];
  const out: NotPlaced[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const { uid, reason, words } = entry as { uid?: unknown; reason?: unknown; words?: unknown };
    if (typeof uid !== "string" || typeof reason !== "string") continue;
    out.push(typeof words === "string" && words ? { uid, reason, words } : { uid, reason });
  }
  return out;
}

export async function startGroup(
  db: Firestore,
  runId: string,
  wanted: StartWanted,
  doors: StartDoors,
  /** What `askBeforeStart` answered for exactly this start when it found nothing to refuse or ask. */
  cleared: StartCleared,
): Promise<GroupStarted | ActRefusal> {
  // Never a group with no campus, whoever calls.
  if (!isGroupCampus(wanted.campus)) return { ok: false, status: 400, error: CHOOSE_A_CAMPUS };
  // Never a start whose people were not asked about: a start cleared for this one, not taken before.
  if (!takeStartCleared(cleared, runId, wanted)) return { ok: false, status: 409, error: START_NOT_ASKED };
  const made = await addGroupAt(db, runId, wanted, { campus: wanted.campus, room: wanted.room });
  if (!made.ok) return made;

  let facilitator: GroupStarted["facilitator"] = null;
  if (wanted.facilitatorUid) {
    const uid = wanted.facilitatorUid;
    try {
      const answer = await doors.facilitators(made.groupId, [uid]);
      const set = ok(answer.status) && Array.isArray(answer.body.facilitatorUids) && answer.body.facilitatorUids.includes(uid);
      const unsure = !set && failedPartWay(answer.status);
      facilitator = { uid, set, error: set || unsure ? null : errorOf(answer.body), unsure };
    } catch (err) {
      console.error("[start a group] the facilitator may not be set", made.groupId, err);
      facilitator = { uid, set: false, error: null, unsure: true };
    }
  }

  let placing: GroupStarted["placing"] = null;
  const uids = [...new Set(wanted.place)];
  if (uids.length > 0) {
    try {
      const answer = await doors.place(runId, uids.map((uid) => ({ uid, groupId: made.groupId })));
      if (ok(answer.status)) {
        const refused = refusedOf(answer.body).filter((each) => uids.includes(each.uid));
        const out = new Set(refused.map((each) => each.uid));
        placing = { placed: uids.filter((uid) => !out.has(uid)), refused, error: null, unsure: false };
      } else if (failedPartWay(answer.status)) {
        placing = { placed: [], refused: [], error: null, unsure: true };
      } else {
        placing = { placed: [], refused: [], error: errorOf(answer.body), unsure: false };
      }
    } catch (err) {
      console.error("[start a group] the people may not all be placed", made.groupId, err);
      placing = { placed: [], refused: [], error: null, unsure: true };
    }
  }

  return {
    ok: true,
    groupId: made.groupId,
    groupName: made.groupName,
    meets: made.meets,
    message: made.message,
    facilitator,
    placing,
  };
}
