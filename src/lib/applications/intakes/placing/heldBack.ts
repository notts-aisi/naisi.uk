/**
 * HELD BACK ON PURPOSE, while groups are placed: the people holding a place
 * on an intake whom its admin or lead has chosen not to place for now, so
 * that groups can go out without them. They stay in Not placed, are not
 * emailed by anything here, and are the only people not placed who will not
 * stop groups being sent.
 *
 * STORED on the intake's side document, beside its other settings:
 *
 *   intakeSettings/{termId}__{intakeId}.heldBack = { <uid>: { byUid, at } }
 *
 * a map from the person's uid to who held them back and when. No words: the
 * reason is their week, which the board works out. At most `HELD_BACK_MOST`
 * people. Browsers are refused the document both ways (`firestore.rules`);
 * one route writes it (`./holdBack.ts`), for an admin or the intake's lead.
 *
 * A HOLD COUNTS ONLY WHILE THE PERSON IS IN NO GROUP THAT STILL MEETS.
 * Placing or moving somebody held back into a group ends the hold in the
 * same write as their seat (the run's allocate route), and so does naming
 * them a facilitator of a group by hand (the group's facilitators route), in
 * the same write as the appointment. A hold still stored on somebody in a
 * group by any other door is read as no hold while they are there: the one
 * rule is `heldNow` in `./model.ts`.
 *
 * TAKEN OUT WITH THE PERSON'S ACCOUNT (`clearIntakeHeldBack` in
 * `src/lib/firestore/accountDeletion.ts`): their key goes from every intake,
 * and a hold another account made keeps its time with nobody named.
 *
 * Pure, with no imports.
 */

/** The most people one intake holds back at once. */
export const HELD_BACK_MOST = 50;

export type HeldBackEntry = { byUid: string | null; at: Date | null };

/** A uid as a map key: what an id part may be, and nothing that could name a path. */
const isKey = (value: string) => /^[A-Za-z0-9_-]{1,128}$/.test(value);

function instantOf(value: unknown): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const stamp = value as { toDate?: () => Date } | null | undefined;
  if (stamp && typeof stamp.toDate === "function") {
    const at = stamp.toDate();
    return at instanceof Date && !Number.isNaN(at.getTime()) ? at : null;
  }
  return null;
}

/**
 * The stored map, read: every key that could be a uid, with who and when
 * (either may be missing). Anything that is not a map reads as nobody held
 * back. Never more than `HELD_BACK_MOST`, in the order the keys came.
 */
export function heldBackOf(raw: unknown): Map<string, HeldBackEntry> {
  const out = new Map<string, HeldBackEntry>();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [uid, value] of Object.entries(raw as Record<string, unknown>)) {
    if (out.size >= HELD_BACK_MOST) break;
    if (!isKey(uid) || !value || typeof value !== "object" || Array.isArray(value)) continue;
    const entry = value as Record<string, unknown>;
    out.set(uid, {
      byUid: typeof entry.byUid === "string" && entry.byUid ? entry.byUid : null,
      at: instantOf(entry.at),
    });
  }
  return out;
}

/** The stored map without this account's key, or null when it has none. */
export function heldBackWithout(raw: unknown, uid: string): Record<string, unknown> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const map = raw as Record<string, unknown>;
  if (!Object.hasOwn(map, uid)) return null;
  const next: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(map)) if (key !== uid) next[key] = value;
  return next;
}

/**
 * The stored map with every hold made BY this account kept, its maker no
 * longer named; null when it names the account nowhere.
 */
export function heldBackUnnamed(raw: unknown, uid: string): Record<string, unknown> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  let changed = false;
  const next: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (value && typeof value === "object" && !Array.isArray(value) && (value as Record<string, unknown>).byUid === uid) {
      next[key] = { ...(value as Record<string, unknown>), byUid: null };
      changed = true;
    } else next[key] = value;
  }
  return changed ? next : null;
}
