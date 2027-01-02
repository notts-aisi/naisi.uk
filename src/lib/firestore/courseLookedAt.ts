import "server-only";
import type { Firestore } from "firebase-admin/firestore";

/**
 * `courseLookedAt/{runId}__{uid}`: WHEN EACH VIEW OF A COURSE'S FEEDBACK TAB
 * WAS LAST IN FRONT OF ONE MEMBER OF STAFF, AS DRAWN, so the tab can mark
 * what is "New since you last looked" alike on their phone and their laptop.
 * One document per reader per course run:
 *
 *   { runId, uid, feedback: { participants, facilitators, course }, updatedAt }
 *
 * each of the three the moment the server drew that view for the reader the
 * last time before they left it (or absent until they first left it), and
 * `updatedAt` the moment last recorded. It says only that: nothing about what
 * they read, when they left, or anybody else.
 *
 * WRITTEN ONLY BY THE BEACON ROUTE (`POST /api/courses/runs/[runId]/looked-at`),
 * when the reader leaves a view, for a reader the tab admits (an admin, or
 * the lead or a co-lead, while they stand, of the intake that names the run):
 * the earlier of the draw's moment the beacon carries and the server's own
 * clock (`lookMomentOf`), and never a moment earlier than the one stored
 * (`markLookedAt`); never by a GET (`tests/get-handlers-readonly.test.mjs`).
 * READ only on the server, by the tab's pages, for the reader's own record
 * alone. The rules block is deny-all, admins included.
 *
 * WHAT TAKES IT AWAY: the account's deletion (by `uid`, `accountDeletion.ts`)
 * and the run's destroy (by `runId`, `courseDeletion.ts`).
 */

export const COURSE_LOOKED_AT_COLLECTION = "courseLookedAt";

/** The three views a look is recorded for. */
export const LOOKED_AT_VIEWS = ["participants", "facilitators", "course"] as const;
export type LookedAtView = (typeof LOOKED_AT_VIEWS)[number];

export type CourseLookedAtDoc = {
  id: string;
  runId: string;
  uid: string;
  /** When each view was last drawn for the reader before they left it, or null for never. */
  feedback: Record<LookedAtView, Date | null>;
  updatedAt: Date | null;
};

/** One reader's record on one run: `{runId}__{uid}`. */
export function courseLookedAtId(runId: string, uid: string): string {
  return `${runId}__${uid}`;
}

type Raw = Record<string, unknown>;

function tsToDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) return value;
  const stamp = value as { toDate?: () => Date };
  return typeof stamp.toDate === "function" ? stamp.toDate() : null;
}

export function normalizeCourseLookedAt(id: string, data: Raw): CourseLookedAtDoc {
  const feedback = data.feedback && typeof data.feedback === "object" && !Array.isArray(data.feedback) ? (data.feedback as Raw) : {};
  return {
    id,
    runId: typeof data.runId === "string" ? data.runId : "",
    uid: typeof data.uid === "string" ? data.uid : "",
    feedback: {
      participants: tsToDate(feedback.participants),
      facilitators: tsToDate(feedback.facilitators),
      course: tsToDate(feedback.course),
    },
    updatedAt: tsToDate(data.updatedAt),
  };
}

/** Whether an id is one a document may carry here: no slash, not empty. */
const addressable = (id: string) => id !== "" && !id.includes("/");

/**
 * The reader's own record on the run, or null when they have never looked
 * (or the record names another run or reader). One document by its id.
 */
export async function readCourseLookedAt(db: Firestore, runId: string, uid: string): Promise<CourseLookedAtDoc | null> {
  if (!addressable(runId) || !addressable(uid)) return null;
  const snap = await db.collection(COURSE_LOOKED_AT_COLLECTION).doc(courseLookedAtId(runId, uid)).get();
  if (!snap.exists) return null;
  const record = normalizeCourseLookedAt(snap.id, (snap.data() ?? {}) as Raw);
  return record.runId === runId && record.uid === uid ? record : null;
}

/**
 * THE MOMENT A LOOK IS RECORDED AS, from the draw's time a beacon posts
 * (`drawnAt`, in milliseconds) and the route's own clock: the EARLIER of the
 * two. Null, so nothing is written, for anything that is not a time (not a
 * whole number of milliseconds, or before 1970) and for a time after the
 * clock: a look is never recorded as later than the server's own moment of
 * hearing it, so a value from a browser can only keep the reader's own marks
 * new for longer, never mark seen what came after the post.
 */
export function lookMomentOf(drawnAt: unknown, now: Date): Date | null {
  if (typeof drawnAt !== "number" || !Number.isSafeInteger(drawnAt) || drawnAt < 0) return null;
  if (drawnAt > now.getTime()) return null;
  return new Date(Math.min(drawnAt, now.getTime()));
}

/**
 * RECORD THAT THE READER LOOKED AT ONE VIEW AS OF `at`: the view's instant
 * and `updatedAt` set to `at`, the other views left as they are (a merge on
 * the reader's own document, made if it is not there). NEVER BACKWARDS: when
 * the view's stored instant is `at` or later, nothing is written and the
 * answer is false (a post from an older draw, from a second tab or a copy
 * the router kept, changes nothing). In one transaction, so two posts at once
 * keep the later. The beacon route is its one caller.
 */
export async function markLookedAt(db: Firestore, runId: string, uid: string, view: LookedAtView, at: Date): Promise<boolean> {
  if (!addressable(runId) || !addressable(uid)) return false;
  const ref = db.collection(COURSE_LOOKED_AT_COLLECTION).doc(courseLookedAtId(runId, uid));
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const stored = snap.exists ? normalizeCourseLookedAt(snap.id, (snap.data() ?? {}) as Raw).feedback[view] : null;
    if (stored && stored.getTime() >= at.getTime()) return false;
    tx.set(ref, { runId, uid, feedback: { [view]: at }, updatedAt: at }, { merge: true });
    return true;
  });
}

const DELETE_PAGE_SIZE = 200;
const DELETE_MAX_PAGES = 50;

/**
 * The account deletion's step: every record of this reader's, on every run,
 * by the one equality on `uid`, a page at a time. Every record a page reads
 * is deleted, so each page is read again from the top. It THROWS when it
 * stops without having drained (the pages ran out first), so the cascade
 * says the deletion did not finish (`partialFailure`); an empty page, or a
 * short one, is the end.
 */
export async function deleteCourseLookedAtOf(db: Firestore, uid: string): Promise<number> {
  if (!addressable(uid)) return 0;
  let deleted = 0;
  let drained = false;
  for (let page = 0; page < DELETE_MAX_PAGES; page += 1) {
    const snap = await db.collection(COURSE_LOOKED_AT_COLLECTION).where("uid", "==", uid).limit(DELETE_PAGE_SIZE).get();
    if (snap.empty) {
      drained = true;
      break;
    }
    const batch = db.batch();
    for (const doc of snap.docs) batch.delete(doc.ref);
    await batch.commit();
    deleted += snap.docs.length;
    if (snap.docs.length < DELETE_PAGE_SIZE) {
      drained = true;
      break;
    }
  }
  if (!drained) throw new Error(`${COURSE_LOOKED_AT_COLLECTION} did not drain after ${DELETE_MAX_PAGES} pages`);
  return deleted;
}
