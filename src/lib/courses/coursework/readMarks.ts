import "server-only";
import { FieldValue } from "firebase-admin/firestore";
import type { ReadMark } from "./pieceState";

/**
 * THE TEAM'S READ MARKS AND POINT-OUTS ON SOMEBODY'S WEEK: the one store of
 * both, on the person's week record (`courseWeekWork/{runId}__{uid}__{weekId}`,
 * which every browser is refused and the person never reads). Kept only on a
 * run an intake of a per-course term names; a course of a combined form keeps
 * `firstReadAt` (`src/lib/courses/weekWork/firstRead.ts`) exactly as it was.
 *
 * THE FIELDS
 *  - `teamRead`: piece id (a written answer's block, a task's, a link box's,
 *    a reflection's prompt, a fill-in box) to `{ at, byUid, version }`: the
 *    last time somebody on the team said they had read it, who, and the
 *    version of the piece they read (`pieceVersionOf`, sent back by the page
 *    that drew it). ONE MARK FOR THE WHOLE TEAM, overwritten by the next
 *    reader. Whether it has changed since is worked out (`readingStateOf`),
 *    never stored. Undo takes off only the caller's own mark, so a mark that
 *    replaced somebody else's and is then undone leaves the piece unmarked:
 *    one mark a piece cannot remember the one it replaced.
 *  - `pointOuts`: the writer's uid to piece id to `{ kind, role, at }`:
 *    "Standout" or "Needs a hand" for ONE PIECE, as an admin, the lead or a
 *    facilitator of the person's group. Each writer's own, one a piece;
 *    pressed again, it is taken off.
 *  - `pointOutByUids`: the writers holding any entry in `pointOuts`, as a flat
 *    list, written in the SAME write as every change to `pointOuts`
 *    (`pointOutPatch`), so an account's deletion finds its entries on other
 *    people's records with one `array-contains`.
 * Both times are the server's own (`serverTimestamp`), never a browser's.
 *
 * WHO WRITES: `POST /api/courses/runs/[runId]/work-read`, for anybody the one
 * gate lets act on the person's work (`writtenReviewRole`: the facilitators
 * named on the person's group, the course's lead and admins; never the person
 * themselves, an admin included; a facilitator's own work the lead's and
 * admins' alone).
 *
 * WHO READS: the marks, the same people; the point-outs, by `pointOutsFor`:
 * every entry with who wrote it for an admin or the lead, a facilitator only
 * their own (to draw their buttons pressed), and the person never. A rating
 * and the team's note are not here: they are on the ratings' own record, the
 * lead's and admins' alone.
 *
 * NOTHING THE PERSON IS SENT NAMES THEM: `normalizeCourseWeekWork`, which
 * every reader of a person's own record goes through, leaves all three out,
 * and this file is the one reader of them
 * (`tests/course-read-marks.test.mjs` walks the tree for another). The
 * person's own pages may ask ONE question of the marks, through ONE door,
 * `newVersionReadBy` in `./newVersionRead.ts`: for a piece asked for again,
 * whether its new version has been read, by whom (a name) and on which day.
 *
 * WHAT TAKES THEM AWAY: the person's record goes whole with their account
 * (by `uid`) and with the run's destroy (by `runId`). A deleted account's own
 * point-outs on other people's records are taken out by field path, found by
 * `pointOutByUids` (`clearPointOutsBy` in `src/lib/firestore/accountDeletion.ts`).
 * A mark naming a deleted account in `byUid` stays as an id.
 */

export const TEAM_READ_FIELD = "teamRead";
export const POINT_OUTS_FIELD = "pointOuts";
export const POINT_OUT_BY_UIDS_FIELD = "pointOutByUids";

/** The two ways of pointing a piece out to the team. */
export const POINT_OUT_KINDS = ["standout", "needs-a-hand"] as const;
export type PointOutKind = (typeof POINT_OUT_KINDS)[number];

/** As what somebody pointed it out: the person's group's facilitator, the course's lead, or an admin. */
export const POINT_OUT_ROLES = ["facilitator", "lead", "admin"] as const;
export type PointOutRole = (typeof POINT_OUT_ROLES)[number];

/** One piece's mark, as stored: when, who, and the version they read (null for a mark stored before marks kept one). */
export type TeamReadMark = { at: Date; byUid: string; version: Date | null };

/** One writer's point-out on one piece. */
export type PointOut = { byUid: string; pieceId: string; kind: PointOutKind; role: PointOutRole; at: Date };

/** Everything this store keeps on one record. */
export type ReadMarks = {
  teamRead: Map<string, TeamReadMark>;
  pointOuts: PointOut[];
  pointOutByUids: string[];
};

export const NO_READ_MARKS: ReadMarks = { teamRead: new Map(), pointOuts: [], pointOutByUids: [] };

type Raw = Record<string, unknown>;

function instantOf(stamp: unknown): Date | null {
  const at = stamp instanceof Date ? stamp : typeof (stamp as { toDate?: unknown })?.toDate === "function" ? (stamp as { toDate: () => Date }).toDate() : null;
  return at && !Number.isNaN(at.getTime()) ? at : null;
}

function mapOf(value: unknown): Raw {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Raw) : {};
}

export function isPointOutKind(value: unknown): value is PointOutKind {
  return (POINT_OUT_KINDS as readonly unknown[]).includes(value);
}

function isPointOutRole(value: unknown): value is PointOutRole {
  return (POINT_OUT_ROLES as readonly unknown[]).includes(value);
}

/** The marks and point-outs stored on a record. Never throws: anything not of the shape is left out. */
export function readMarksOf(data: Raw | null | undefined): ReadMarks {
  if (!data) return { teamRead: new Map(), pointOuts: [], pointOutByUids: [] };
  const teamRead = new Map<string, TeamReadMark>();
  for (const [id, value] of Object.entries(mapOf(data[TEAM_READ_FIELD]))) {
    const entry = mapOf(value);
    const at = instantOf(entry.at);
    if (at && id) teamRead.set(id, { at, byUid: typeof entry.byUid === "string" ? entry.byUid : "", version: instantOf(entry.version) });
  }
  const pointOuts: PointOut[] = [];
  for (const [byUid, pieces] of Object.entries(mapOf(data[POINT_OUTS_FIELD]))) {
    for (const [pieceId, value] of Object.entries(mapOf(pieces))) {
      const entry = mapOf(value);
      const at = instantOf(entry.at);
      if (byUid && pieceId && at && isPointOutKind(entry.kind) && isPointOutRole(entry.role)) pointOuts.push({ byUid, pieceId, kind: entry.kind, role: entry.role, at });
    }
  }
  pointOuts.sort((a, b) => a.at.getTime() - b.at.getTime() || a.byUid.localeCompare(b.byUid) || a.pieceId.localeCompare(b.pieceId));
  const listed = data[POINT_OUT_BY_UIDS_FIELD];
  const pointOutByUids = Array.isArray(listed) ? [...new Set(listed.filter((uid): uid is string => typeof uid === "string" && uid !== ""))] : [];
  return { teamRead, pointOuts, pointOutByUids };
}

/** A piece's mark as `readingStateOf` takes it, or null with none. */
export function markOf(marks: ReadMarks, pieceId: string): ReadMark | null {
  const mark = marks.teamRead.get(pieceId);
  return mark ? { at: mark.at, version: mark.version } : null;
}

/** Every piece's mark, by id, as `pieceFactsOf` takes them. */
export function pieceMarksOf(marks: ReadMarks): Map<string, ReadMark> {
  return new Map([...marks.teamRead].map(([id, mark]) => [id, { at: mark.at, version: mark.version }]));
}

/** Who marked a piece read last, or null with no mark. */
export function markedByOf(marks: ReadMarks, pieceId: string): string | null {
  return marks.teamRead.get(pieceId)?.byUid ?? null;
}

/** Every piece id carrying a mark. */
export function markedIdsOf(marks: ReadMarks): string[] {
  return [...marks.teamRead.keys()];
}

/** Who is reading, as far as the point-outs care: `mayAct` is the one gate's answer on this person's work. */
export type PointOutReader = { uid: string; isAdmin: boolean; isLead: boolean; mayAct: boolean };

/**
 * WHICH POINT-OUTS A READER MAY READ: none unless the one gate lets them act
 * on the person's work; then every entry, with who wrote it, for an admin or
 * the course's lead, and only their own for anybody else (a facilitator of
 * the person's group, to draw their buttons pressed). Never the person.
 */
export function pointOutsFor(reader: PointOutReader, marks: ReadMarks): PointOut[] {
  if (!reader.mayAct || !reader.uid) return [];
  if (reader.isAdmin || reader.isLead) return [...marks.pointOuts];
  return marks.pointOuts.filter((entry) => entry.byUid === reader.uid);
}

/** The reader's own point-outs on the week, by piece id. */
export function ownPointOuts(marks: ReadMarks, uid: string): Map<string, PointOutKind> {
  return new Map(marks.pointOuts.filter((entry) => entry.byUid === uid).map((entry) => [entry.pieceId, entry.kind]));
}

// ---------------------------------------------------------------------------
// Writes, for `set(ref, patch, { merge: true })`
// ---------------------------------------------------------------------------
//
// Each patch names the entries it changes inside its map and nothing else, so
// a merge leaves every other entry as it is, and a FieldValue.delete() takes
// one entry out. A nested map rather than a dotted path: a piece's id is a
// map key here, whatever it holds.

/**
 * The marks `read` set now by `byUid`, each with the version of the piece it
 * was made against, and the marks `unread` taken off. The caller decides
 * which of `unread` are theirs to take.
 */
export function teamReadPatch(input: { read: ReadonlyArray<{ id: string; version: Date | null }>; unread: readonly string[]; byUid: string }): Raw {
  // An empty map in a merge replaces the whole stored map, so a patch that changes no mark names no field.
  if (input.read.length === 0 && input.unread.length === 0) return {};
  const entries: Raw = {};
  for (const id of input.unread) entries[id] = FieldValue.delete();
  for (const { id, version } of input.read) entries[id] = { at: FieldValue.serverTimestamp(), byUid: input.byUid, version };
  return { [TEAM_READ_FIELD]: entries };
}

/**
 * A WRITER'S POINT-OUTS SET OR TAKEN OFF, piece by piece, with the flat list
 * of writers in the same patch, always: `tests/course-read-marks.test.mjs`
 * holds every write of `pointOuts` to writing `pointOutByUids` beside it.
 * `changes` maps a piece id to the point-out wanted on it, or null to take
 * it off; `stored` is the writer's own as the record holds them now. A change
 * that changes nothing is left out, and a patch of none names no field. When
 * none of the writer's are left, their entry goes whole and they leave the
 * list.
 */
export function pointOutPatch(
  byUid: string,
  changes: ReadonlyMap<string, { kind: PointOutKind; role: PointOutRole } | null>,
  stored: ReadonlyMap<string, PointOutKind>,
): Raw {
  const entries: Raw = {};
  const takenOff = new Set<string>();
  for (const [pieceId, entry] of changes) {
    if (entry === null) {
      if (!stored.has(pieceId)) continue;
      takenOff.add(pieceId);
      entries[pieceId] = FieldValue.delete();
    } else if (stored.get(pieceId) !== entry.kind) {
      entries[pieceId] = { kind: entry.kind, role: entry.role, at: FieldValue.serverTimestamp() };
    }
  }
  if (Object.keys(entries).length === 0) return {};
  // What the writer holds once this is written: what was stored and is not taken off, and what is set.
  const left = [...stored.keys(), ...[...changes].flatMap(([pieceId, entry]) => (entry ? [pieceId] : []))].filter((pieceId) => !takenOff.has(pieceId));
  return left.length === 0
    ? { [POINT_OUTS_FIELD]: { [byUid]: FieldValue.delete() }, [POINT_OUT_BY_UIDS_FIELD]: FieldValue.arrayRemove(byUid) }
    : { [POINT_OUTS_FIELD]: { [byUid]: entries }, [POINT_OUT_BY_UIDS_FIELD]: FieldValue.arrayUnion(byUid) };
}
