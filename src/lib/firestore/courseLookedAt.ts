import "server-only";
import type { Firestore } from "firebase-admin/firestore";

/**
 * `courseLookedAt/{runId}__{uid}`: WHEN ONE MEMBER OF STAFF LAST LOOKED AT
 * EACH VIEW OF A COURSE'S FEEDBACK TAB, so the tab can mark what is "New
 * since you last looked" alike on their phone and their laptop. One document
 * per reader per course run:
 *
 *   { runId, uid, feedback: { participants, facilitators, course }, updatedAt }
 *
 * each of the three an instant (or absent until that view was first looked
 * at). It says only when that person last opened each view: nothing about
 * what they read, and nothing about anybody else.
 *
 * WRITTEN ONLY BY THE BEACON ROUTE (`POST /api/courses/runs/[runId]/looked-at`),
 * when the reader leaves a view, for a reader the tab admits (an admin, or
 * the lead or a co-lead, while they stand, of the intake that names the run),
 * with the server's own time, and never by a GET
 * (`tests/get-handlers-readonly.test.mjs`). READ only on the server, by the
 * tab's pages, for the reader's own record alone. The rules block is
 * deny-all, admins included.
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
  /** When the reader last looked at each view, or null for never. */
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
 * RECORD THAT THE READER LOOKED AT ONE VIEW NOW: the view's instant and
 * `updatedAt` set to `at`, the other views left as they are (a merge on the
 * reader's own document, made if it is not there). The beacon route is its
 * one caller.
 */
export async function markLookedAt(db: Firestore, runId: string, uid: string, view: LookedAtView, at: Date): Promise<void> {
  if (!addressable(runId) || !addressable(uid)) return;
  await db
    .collection(COURSE_LOOKED_AT_COLLECTION)
    .doc(courseLookedAtId(runId, uid))
    .set({ runId, uid, feedback: { [view]: at }, updatedAt: at }, { merge: true });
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
